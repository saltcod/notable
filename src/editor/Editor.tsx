/**
 * The writing surface — a fully WYSIWYG Tiptap body that fills the page. Edits
 * stream to disk via debounced saves; the note's title is edited up in the top
 * bar (see TopBar). The user only ever sees rich text — never Markdown syntax.
 *
 * The component is mounted with `key={note.path}` by the parent, so switching
 * notes gives us a clean editor initialised from that note's Markdown.
 */

import { useEditor, EditorContent, BubbleMenu, type Editor as TiptapEditor } from "@tiptap/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FindBar } from "../ui/FindBar";
import { EditorContextMenu } from "./ContextMenu";
import { findStep } from "./Find";
import { hasMultipleCursors } from "./MultiCursor";
import { readImage } from "@tauri-apps/plugin-clipboard-manager";
import type { Note } from "../types";
import { editorExtensions } from "./extensions";
import { useStore } from "../app/store";
import { useSettings } from "../app/settings";
import { useDebouncedCallback } from "../hooks/useDebouncedCallback";
import { openExternal, saveImage } from "../files/api";
import { EditorBubble } from "../ui/EditorBubble";
import { TableControls } from "./TableControls";
import { applyColwidths, embedColwidths, extractColwidthComments } from "./tableWidths";

/** Encode raw RGBA pixels (from the Tauri clipboard) into PNG bytes. */
async function rgbaToPng(rgba: Uint8Array, width: number, height: number): Promise<Uint8Array> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no 2d canvas context");
  ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), width, height), 0, 0);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("failed to encode PNG");
  return new Uint8Array(await blob.arrayBuffer());
}

interface EditorProps {
  note: Note;
  /** Stable across renames (unlike `note.path`) — see useActiveNoteKey. */
  editorKey: string;
}

export function Editor({ note, editorKey }: EditorProps) {
  const saveNote = useStore((s) => s.saveNote);

  const bodyRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<TiptapEditor | null>(null);

  // Save image File objects (from drops or pastes) into <folder>/images and
  // insert them as relative-path Markdown references.
  const insertImageFiles = async (files: File[]) => {
    const folder = useStore.getState().folder;
    if (!folder) return;
    for (const file of files) {
      if (!file.type.startsWith("image/")) continue;
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const ext = (file.name.split(".").pop() || file.type.split("/")[1] || "png").toLowerCase();
        const rel = await saveImage(folder, bytes, ext);
        editorRef.current?.chain().focus().setImage({ src: rel }).run();
      } catch (err) {
        console.error("Failed to save dropped image", err);
      }
    }
  };

  // Insert an image sitting on the system clipboard (screenshots, "copy image",
  // etc.). WKWebView hides these from the web clipboard API, so we read the
  // bitmap through Tauri, encode it to PNG, and save it like any other image.
  // Returns true if an image was inserted.
  const insertClipboardImage = async (): Promise<boolean> => {
    const folder = useStore.getState().folder;
    if (!folder) return false;
    try {
      const image = await readImage();
      const rgba = await image.rgba();
      const { width, height } = await image.size();
      if (!width || !height) return false;
      const png = await rgbaToPng(new Uint8Array(rgba), width, height);
      const relPath = await saveImage(folder, png, "png");
      editorRef.current?.chain().focus().setImage({ src: relPath }).run();
      return true;
    } catch {
      // Usually means no image on the clipboard (a plain text paste).
      return false;
    }
  };

  // File drops from Finder/desktop. Tauri's native drag-drop is disabled
  // (dragDropEnabled: false) so that in-editor block dragging works — which
  // means the webview would otherwise navigate to a dropped file. We cancel
  // that default for *file* drags only and import the images ourselves, while
  // leaving non-file drags (block reordering) to ProseMirror.
  useEffect(() => {
    const hasFiles = (e: DragEvent) =>
      Array.from(e.dataTransfer?.types ?? []).includes("Files");
    const onDragOver = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return; // internal block drag — let ProseMirror handle it
      e.preventDefault();
      const images = Array.from(e.dataTransfer?.files ?? []).filter((f) =>
        f.type.startsWith("image/"),
      );
      if (images.length) void insertImageFiles(images);
    };
    document.addEventListener("dragover", onDragOver, true);
    document.addEventListener("drop", onDrop, true);
    return () => {
      document.removeEventListener("dragover", onDragOver, true);
      document.removeEventListener("drop", onDrop, true);
    };
    // editorRef / store access inside are stable; register once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Paste. First try the web clipboard (a real image File/item), then fall back
  // to reading the system clipboard bitmap through Tauri. Text pastes carry no
  // image and fall through to the editor's normal handling.
  useEffect(() => {
    const onPaste = async (e: ClipboardEvent) => {
      const cd = e.clipboardData;
      const items = cd ? Array.from(cd.items) : [];

      const folder = useStore.getState().folder;
      if (!folder) return;

      // 1) Image present in the web clipboard payload.
      const imageItems = items.filter((i) => i.kind === "file" && i.type.startsWith("image/"));
      const files = cd ? Array.from(cd.files).filter((f) => f.type.startsWith("image/")) : [];
      const webFiles = files.length
        ? files
        : imageItems.map((i) => i.getAsFile()).filter((f): f is File => f !== null);
      if (webFiles.length) {
        e.preventDefault();
        await insertImageFiles(webFiles);
        return;
      }

      // 2) No web image — try the OS clipboard bitmap via Tauri.
      const inserted = await insertClipboardImage();
      if (inserted) e.preventDefault();
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const debouncedSave = useDebouncedCallback(
    (content: string) => saveNote(note.path, content),
    400,
  );

  // Plain Markdown tables have no syntax for per-column pixel widths, so a
  // resize is smuggled in as an HTML comment after the table (see
  // tableWidths.ts) — strip it back out before handing the note to the
  // parser, then reapply the widths to the tables it produces.
  const { cleanMarkdown, widthsList } = useMemo(
    () => extractColwidthComments(note.content),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editorKey],
  );

  const editor = useEditor(
    {
      extensions: editorExtensions,
      content: cleanMarkdown,
      autofocus: "end",
      editorProps: {
        attributes: { class: "note-body", spellcheck: String(useSettings.getState().settings.spellcheck) },
      },
      onCreate: ({ editor }) => {
        applyColwidths(editor, widthsList);
      },
      onUpdate: ({ editor }) => {
        const markdown = embedColwidths(editor.storage.markdown.getMarkdown(), editor.state.doc);
        debouncedSave(markdown);
      },
    },
    [editorKey],
  );

  // Always point at the *current* live editor so the drag/paste handlers never
  // insert into a stale or destroyed instance.
  editorRef.current = editor;

  // Spell check follows the toolbar toggle, live (no editor rebuild).
  const spellcheck = useSettings((s) => s.settings.spellcheck);
  useEffect(() => {
    if (!editor) return;
    editor.view.dom.setAttribute("spellcheck", String(spellcheck));
  }, [editor, spellcheck]);

  // ⌘I or ⌘F opens find-in-note; ⌘G / ⌘⇧G step through matches. (This shadows the editor's ⌘I italic shortcut; the
  // bubble menu still has an italic button.) Capture phase + stopPropagation
  // so ProseMirror never sees the keystroke.
  // Right-click menu open? Suppress the selection bubble so they don't overlap.
  const [, setCtxOpenState] = useState(false);
  const ctxOpenRef = useRef(false);
  const setCtxOpen = useCallback((open: boolean) => {
    ctxOpenRef.current = open;
    setCtxOpenState(open);
  }, []);
  const [findOpen, setFindOpen] = useState(false);
  const [findFocusToken, setFindFocusToken] = useState(0);
  const findOpenRef = useRef(false);
  findOpenRef.current = findOpen;
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      // ⌘G / ⌘⇧G — next / previous match while the find bar is open, from
      // anywhere (find box or note).
      if (k === "g" && findOpenRef.current && editorRef.current) {
        e.preventDefault();
        e.stopPropagation();
        findStep(editorRef.current, e.shiftKey ? -1 : 1);
        return;
      }
      if (e.shiftKey || (k !== "i" && k !== "f")) return;
      if (useStore.getState().paletteOpen) return;
      e.preventDefault();
      e.stopPropagation();
      setFindOpen(true);
      setFindFocusToken((n) => n + 1);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);

  // Clicking the empty space below the content (the page's bottom padding) drops
  // the cursor into a trailing paragraph — so there's always a way in even when
  // the last block is an image or other void node with nothing after it.
  const onTailMouseDown = useCallback(
    (e: React.MouseEvent) => {
      // Only padding clicks (the page element itself), not clicks on content.
      if (e.target !== e.currentTarget || !editor) return;
      e.preventDefault();
      const { doc } = editor.state;
      const last = doc.lastChild;
      const isEmptyParagraph = last?.type.name === "paragraph" && last.content.size === 0;
      if (isEmptyParagraph) {
        editor.chain().focus("end").run();
      } else {
        editor.chain().insertContentAt(doc.content.size, { type: "paragraph" }).focus("end").run();
      }
    },
    [editor],
  );

  // Open links in the user's browser instead of navigating the app webview.
  const onBodyClick = useCallback((e: React.MouseEvent) => {
    const anchor = (e.target as HTMLElement).closest("a");
    if (anchor) {
      const href = anchor.getAttribute("href");
      if (href) {
        e.preventDefault();
        void openExternal(href);
      }
    }
  }, []);

  return (
    <div className="editor">
      {editor && findOpen && (
        <FindBar
          editor={editor}
          focusToken={findFocusToken}
          onClose={() => {
            setFindOpen(false);
            editor.commands.focus();
          }}
        />
      )}
      <div className="editor-scroll">
        <div className="editor-page" ref={pageRef} onMouseDown={onTailMouseDown}>
          <div ref={bodyRef} onClick={onBodyClick}>
            {editor && (
              <BubbleMenu
                editor={editor}
                tippyOptions={{ duration: 120 }}
                shouldShow={({ state, from, to }) =>
                  useSettings.getState().settings.selectionToolbar &&
                  from !== to &&
                  !ctxOpenRef.current &&
                  !hasMultipleCursors(state)
                }
              >
                <EditorBubble editor={editor} />
              </BubbleMenu>
            )}
            <EditorContent editor={editor} />
          </div>
          {editor && <EditorContextMenu editor={editor} onOpenChange={setCtxOpen} />}
          {editor && <TableControls editor={editor} container={pageRef} />}
        </div>
      </div>
    </div>
  );
}
