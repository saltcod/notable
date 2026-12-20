/**
 * In-note find (⌘I). A ProseMirror plugin that highlights every match of a
 * query with inline decorations — the document itself is never modified, so
 * nothing about searching reaches the saved Markdown.
 *
 * Case-insensitive, plain-text match within each textblock. The "current"
 * match gets an extra class; `findStep` moves it forward/back (wrapping).
 */

import { Extension, type Editor } from "@tiptap/react";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Node as PMNode } from "@tiptap/pm/model";

export interface FindMatch {
  from: number;
  to: number;
}

interface FindState {
  query: string;
  matches: FindMatch[];
  index: number;
  decorations: DecorationSet;
}

export const findKey = new PluginKey<FindState>("find");

type FindMeta = { query: string } | { step: 1 | -1 };

function findMatches(doc: PMNode, query: string): FindMatch[] {
  const matches: FindMatch[] = [];
  if (!query) return matches;
  const needle = query.toLowerCase();
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    // One char per inline leaf (images, hard breaks) keeps string offsets
    // aligned 1:1 with document positions, even across bold/italic splits.
    const text = node.textBetween(0, node.content.size, undefined, "￼").toLowerCase();
    let i = text.indexOf(needle);
    while (i !== -1) {
      matches.push({ from: pos + 1 + i, to: pos + 1 + i + needle.length });
      i = text.indexOf(needle, i + needle.length);
    }
    return false;
  });
  return matches;
}

function build(doc: PMNode, query: string, index: number): FindState {
  const matches = findMatches(doc, query);
  const current = matches.length ? Math.min(Math.max(index, 0), matches.length - 1) : 0;
  const decorations = DecorationSet.create(
    doc,
    matches.map((m, i) =>
      Decoration.inline(m.from, m.to, {
        class: i === current ? "find-match find-current" : "find-match",
      }),
    ),
  );
  return { query, matches, index: current, decorations };
}

export const Find = Extension.create({
  name: "find",
  addProseMirrorPlugins() {
    return [
      new Plugin<FindState>({
        key: findKey,
        state: {
          init: (_, { doc }) => build(doc, "", 0),
          apply(tr, prev) {
            const meta = tr.getMeta(findKey) as FindMeta | undefined;
            if (meta && "query" in meta) return build(tr.doc, meta.query, 0);
            if (meta && "step" in meta) {
              const n = prev.matches.length;
              if (!n) return prev;
              return build(tr.doc, prev.query, (prev.index + meta.step + n) % n);
            }
            if (tr.docChanged && prev.query) return build(tr.doc, prev.query, prev.index);
            return prev;
          },
        },
        props: {
          decorations: (state) => findKey.getState(state)?.decorations ?? null,
        },
      }),
    ];
  },
});

export function findState(editor: Editor): FindState | undefined {
  return findKey.getState(editor.state);
}

export function setFindQuery(editor: Editor, query: string) {
  editor.view.dispatch(editor.state.tr.setMeta(findKey, { query }));
  scrollToCurrent(editor);
}

export function findStep(editor: Editor, step: 1 | -1) {
  editor.view.dispatch(editor.state.tr.setMeta(findKey, { step }));
  scrollToCurrent(editor);
}

/** Scroll the current match into view without moving the selection or focus. */
function scrollToCurrent(editor: Editor) {
  const s = findState(editor);
  const m = s?.matches[s.index];
  if (!m) return;
  try {
    const { node } = editor.view.domAtPos(m.from);
    const el = node instanceof Element ? node : node.parentElement;
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
  } catch {
    /* position no longer in the DOM — nothing to scroll to */
  }
}
