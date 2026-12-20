/**
 * Right-click menu for the editor. WKWebView's native menu has no spelling
 * replacements, so we draw our own: misspelling suggestions (from macOS's
 * NSSpellChecker via the `spell_check` command), Add to Dictionary, then the
 * usual Cut / Copy / Paste.
 */

import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { readText } from "@tauri-apps/plugin-clipboard-manager";
import type { Editor } from "@tiptap/react";
import { wordAt } from "./words";

interface MenuState {
  x: number;
  y: number;
  /** The misspelled word under the cursor, with its document range. */
  word: { text: string; from: number; to: number } | null;
  suggestions: string[];
  hasSelection: boolean;
}

export function EditorContextMenu({
  editor,
  onOpenChange,
}: {
  editor: Editor;
  /** Lets the parent hide other floating UI (the formatting bubble) meanwhile. */
  onOpenChange?: (open: boolean) => void;
}) {
  const [menu, setMenu] = useState<MenuState | null>(null);
  useEffect(() => {
    onOpenChange?.(menu !== null);
  }, [menu, onOpenChange]);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const dom = editor.view.dom;
    const onContextMenu = async (e: MouseEvent) => {
      e.preventDefault();
      const { from, to } = editor.state.selection;
      const hit = editor.view.posAtCoords({ left: e.clientX, top: e.clientY });
      let word = hit ? wordAt(editor, hit.pos) : null;
      let suggestions: string[] = [];
      if (word && editor.view.dom.getAttribute("spellcheck") !== "false") {
        try {
          const r = await invoke<{ misspelled: boolean; suggestions: string[] }>("spell_check", {
            word: word.text,
          });
          if (r.misspelled) suggestions = r.suggestions.slice(0, 6);
          else word = null;
        } catch {
          word = null;
        }
      } else {
        word = null;
      }
      setMenu({ x: e.clientX, y: e.clientY, word, suggestions, hasSelection: from !== to });
    };
    dom.addEventListener("contextmenu", onContextMenu);
    return () => dom.removeEventListener("contextmenu", onContextMenu);
  }, [editor]);

  // Dismiss on outside click, Escape, or scroll.
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    window.addEventListener("mousedown", onDown, true);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("wheel", close, true);
    window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("mousedown", onDown, true);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("wheel", close, true);
      window.removeEventListener("blur", close);
    };
  }, [menu]);

  if (!menu) return null;

  const run = (fn: () => void | Promise<void>) => () => {
    setMenu(null);
    void fn();
  };
  const replace = (text: string) =>
    run(() => {
      const w = menu.word!;
      editor.view.dispatch(editor.state.tr.insertText(text, w.from, w.to));
      editor.commands.focus();
    });
  const exec = (cmd: "cut" | "copy") =>
    run(() => {
      editor.commands.focus();
      document.execCommand(cmd);
    });
  const paste = run(async () => {
    const text = await readText().catch(() => "");
    if (text) {
      editor.commands.focus();
      editor.view.pasteText(text);
    }
  });
  const learn = run(async () => {
    await invoke("spell_learn", { word: menu.word!.text });
    // Nudge the webview to re-check so the squiggle disappears.
    const dom = editor.view.dom;
    dom.setAttribute("spellcheck", "false");
    requestAnimationFrame(() => dom.setAttribute("spellcheck", "true"));
  });

  // Keep the menu on-screen.
  const left = Math.min(menu.x, window.innerWidth - 220);
  const top = Math.min(menu.y, window.innerHeight - 260);

  return (
    <div ref={ref} className="ctx-menu" style={{ left, top }} onContextMenu={(e) => e.preventDefault()}>
      {menu.word && (
        <>
          {menu.suggestions.length ? (
            menu.suggestions.map((s) => (
              <button key={s} className="ctx-item ctx-suggestion" onClick={replace(s)}>
                {s}
              </button>
            ))
          ) : (
            <div className="ctx-item ctx-empty">No suggestions</div>
          )}
          <button className="ctx-item" onClick={learn}>
            Add to Dictionary
          </button>
          <div className="ctx-sep" />
        </>
      )}
      <button className="ctx-item" disabled={!menu.hasSelection} onClick={exec("cut")}>
        Cut
      </button>
      <button className="ctx-item" disabled={!menu.hasSelection} onClick={exec("copy")}>
        Copy
      </button>
      <button className="ctx-item" onClick={paste}>
        Paste
      </button>
    </div>
  );
}
