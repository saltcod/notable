import type { Editor } from "@tiptap/react";

const WORD_CHAR = /[\p{L}\p{N}'’]/u;

/** The word touching a document position, or null. */
export function wordAt(editor: Editor, pos: number) {
  const $pos = editor.state.doc.resolve(pos);
  const block = $pos.parent;
  if (!block.isTextblock) return null;
  // One char per inline leaf keeps string offsets aligned with positions.
  const text = block.textBetween(0, block.content.size, undefined, "￼");
  const offset = $pos.parentOffset;
  let a = offset;
  let b = offset;
  while (a > 0 && WORD_CHAR.test(text[a - 1])) a--;
  while (b < text.length && WORD_CHAR.test(text[b])) b++;
  if (a === b) return null;
  const start = $pos.start();
  return { text: text.slice(a, b), from: start + a, to: start + b };
}
