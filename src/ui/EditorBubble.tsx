/**
 * The selection bubble menu — appears when text is selected, mirroring
 * Notion's inline formatting affordance. Pure mark/heading toggles; no syntax.
 */

import type { Editor } from "@tiptap/react";
import { LinkIcon } from "./Icons";

interface Props {
  editor: Editor;
}

export function EditorBubble({ editor }: Props) {
  const setLink = () => {
    const previous = editor.getAttributes("link").href as string | undefined;
    const url = window.prompt("Link URL", previous ?? "https://");
    if (url === null) return; // cancelled
    if (url === "") {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      return;
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
  };

  return (
    <div className="bubble">
      <button
        className={editor.isActive("heading", { level: 1 }) ? "active" : ""}
        onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
        title="Heading 1"
      >
        H1
      </button>
      <button
        className={editor.isActive("heading", { level: 2 }) ? "active" : ""}
        onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
        title="Heading 2"
      >
        H2
      </button>
      <span className="bubble-divider" />
      <button
        className={editor.isActive("bold") ? "active" : ""}
        onClick={() => editor.chain().focus().toggleBold().run()}
        title="Bold"
        style={{ fontWeight: 700 }}
      >
        B
      </button>
      <button
        className={editor.isActive("italic") ? "active" : ""}
        onClick={() => editor.chain().focus().toggleItalic().run()}
        title="Italic"
        style={{ fontStyle: "italic" }}
      >
        i
      </button>
      <button
        className={editor.isActive("underline") ? "active" : ""}
        onClick={() => editor.chain().focus().toggleUnderline().run()}
        title="Underline"
        style={{ textDecoration: "underline" }}
      >
        U
      </button>
      <button
        className={editor.isActive("strike") ? "active" : ""}
        onClick={() => editor.chain().focus().toggleStrike().run()}
        title="Strikethrough"
        style={{ textDecoration: "line-through" }}
      >
        S
      </button>
      <button
        className={editor.isActive("code") ? "active" : ""}
        onClick={() => editor.chain().focus().toggleCode().run()}
        title="Inline code"
        style={{ fontFamily: "var(--font-mono)" }}
      >
        {"<>"}
      </button>
      <span className="bubble-divider" />
      <button
        className={editor.isActive("link") ? "active" : ""}
        onClick={setLink}
        title="Link"
      >
        <LinkIcon size={15} />
      </button>
    </div>
  );
}
