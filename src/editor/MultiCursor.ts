/**
 * VSCode-style multiple cursors.
 *
 *   ⌘D   with a bare cursor: select the word under it.
 *        with a selection:   add the next occurrence as another cursor.
 *   Esc  (or any click / arrow key / unrelated edit) drops back to one cursor.
 *
 * ProseMirror only has one selection, so the *newest* cursor is the real
 * selection and the rest live in plugin state, drawn as decorations. Typing,
 * Backspace and Delete are intercepted and applied to every cursor in a single
 * transaction (so one ⌘Z undoes it all).
 */

import { Extension, type Editor } from "@tiptap/react";
import { Plugin, PluginKey, TextSelection, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { wordAt } from "./words";

interface Range {
  from: number;
  to: number;
}

interface MultiState {
  /** The non-primary cursors/selections. */
  extras: Range[];
}

const key = new PluginKey<MultiState>("multiCursor");

/** True while more than one cursor/selection is active. */
export function hasMultipleCursors(state: EditorState): boolean {
  return (key.getState(state)?.extras.length ?? 0) > 0;
}

type Meta = { extras: Range[] };

function setExtras(tr: ReturnType<EditorState["tr"]["setMeta"]>, extras: Range[]) {
  return tr.setMeta(key, { extras } satisfies Meta);
}

/** Every range (extras + primary), sorted by position. */
function allRanges(state: EditorState): Range[] {
  const { from, to } = state.selection;
  return [...(key.getState(state)?.extras ?? []), { from, to }].sort((a, b) => a.from - b.from);
}

/**
 * Replace each range with `edit(range)`'s result (a [from,to,text] triple, where
 * from..to is what to replace) and leave one collapsed cursor after each edit.
 */
function applyToAll(
  view: EditorView,
  edit: (r: Range) => { from: number; to: number; text: string } | null,
): boolean {
  const { state } = view;
  const ranges = allRanges(state);
  const primary = state.selection;
  const tr = state.tr;
  let delta = 0;
  const cursors: number[] = [];
  let primaryIdx = 0;
  ranges.forEach((r, i) => {
    if (r.from === primary.from && r.to === primary.to) primaryIdx = i;
    const e = edit(r);
    if (!e) {
      cursors.push(r.to + delta);
      return;
    }
    const f = e.from + delta;
    const t = e.to + delta;
    if (e.text) tr.insertText(e.text, f, t);
    else tr.delete(f, t);
    delta += e.text.length - (t - f);
    cursors.push(f + e.text.length);
  });
  const sel = TextSelection.create(tr.doc, cursors[primaryIdx]);
  tr.setSelection(sel);
  setExtras(
    tr,
    cursors.filter((_, i) => i !== primaryIdx).map((c) => ({ from: c, to: c })),
  );
  view.dispatch(tr.scrollIntoView());
  return true;
}

/** Next occurrence of `query` at/after `after` (wrapping) not overlapping `taken`. */
function nextMatch(state: EditorState, query: string, after: number, taken: Range[]): Range | null {
  const hits: Range[] = [];
  state.doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    const text = node.textBetween(0, node.content.size, undefined, "￼");
    let i = text.indexOf(query);
    while (i !== -1) {
      hits.push({ from: pos + 1 + i, to: pos + 1 + i + query.length });
      i = text.indexOf(query, i + query.length);
    }
    return false;
  });
  const free = hits.filter((h) => !taken.some((t) => h.from < t.to && h.to > t.from));
  return free.find((h) => h.from >= after) ?? free[0] ?? null;
}

function addNext(editor: Editor): boolean {
  const { state, view } = editor;
  const { from, to, empty } = state.selection;
  if (empty) {
    const w = wordAt(editor, from);
    if (!w) return true;
    view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, w.from, w.to)));
    return true;
  }
  const query = state.doc.textBetween(from, to, "\n", "￼");
  if (!query) return true;
  const ranges = allRanges(state);
  const next = nextMatch(state, query, to, ranges);
  if (!next) return true; // every occurrence already selected
  const tr = state.tr.setSelection(TextSelection.create(state.doc, next.from, next.to));
  setExtras(tr, [...(key.getState(state)?.extras ?? []), { from, to }]);
  view.dispatch(tr.scrollIntoView());
  return true;
}

export const MultiCursor = Extension.create({
  name: "multiCursor",
  addProseMirrorPlugins() {
    const editor = this.editor;
    return [
      new Plugin<MultiState>({
        key,
        state: {
          init: () => ({ extras: [] }),
          apply(tr, prev) {
            const meta = tr.getMeta(key) as Meta | undefined;
            if (meta) return { extras: meta.extras };
            // Clicks, arrow keys, paste, undo… anything we didn't drive → one cursor.
            if (prev.extras.length && (tr.docChanged || tr.selectionSet)) return { extras: [] };
            return prev;
          },
        },
        props: {
          decorations(state) {
            const extras = key.getState(state)?.extras ?? [];
            if (!extras.length) return null;
            return DecorationSet.create(
              state.doc,
              extras.map((r) =>
                r.from === r.to
                  ? Decoration.widget(
                      r.from,
                      () => {
                        const el = document.createElement("span");
                        el.className = "multi-cursor";
                        return el;
                      },
                      { side: 0, key: `mc-${r.from}` },
                    )
                  : Decoration.inline(r.from, r.to, { class: "multi-selection" }),
              ),
            );
          },
          handleKeyDown(view, e) {
            const extras = key.getState(view.state)?.extras ?? [];
            if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "d") {
              e.preventDefault();
              return addNext(editor);
            }
            if (!extras.length) return false;
            if (e.key === "Escape") {
              view.dispatch(setExtras(view.state.tr, []));
              return true;
            }
            if (e.metaKey || e.ctrlKey || e.altKey) return false;
            const doc = view.state.doc;
            if (e.key === "Backspace" || e.key === "Delete") {
              const back = e.key === "Backspace";
              return applyToAll(view, (r) => {
                if (r.from !== r.to) return { from: r.from, to: r.to, text: "" };
                const $p = doc.resolve(r.from);
                if (back && r.from > $p.start()) return { from: r.from - 1, to: r.from, text: "" };
                if (!back && r.from < $p.end()) return { from: r.from, to: r.from + 1, text: "" };
                return null;
              });
            }
            if (e.key === "Enter") {
              // Splitting blocks at many cursors isn't supported — fall back to one.
              view.dispatch(setExtras(view.state.tr, []));
              return false;
            }
            return false;
          },
          handleTextInput(view, _from, _to, text) {
            if (!(key.getState(view.state)?.extras.length)) return false;
            return applyToAll(view, (r) => ({ from: r.from, to: r.to, text }));
          },
        },
      }),
    ];
  },
});
