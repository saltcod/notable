/**
 * Notion-style checklists: completed items sink to the bottom of their list.
 *
 * After any change, each `taskList` is stable-sorted so unchecked items keep
 * their order at the top and checked ones gather at the bottom. The sort is a
 * no-op whenever a list is already in order, so it never disturbs plain typing —
 * it only actually reorders when you tick or untick a box (or paste/split items
 * out of order). Nested checklists are sorted recursively.
 *
 * Reordering edits the document, so the new order is what gets serialised to the
 * Markdown file — the completed-at-bottom layout persists on disk.
 */

import { Extension } from "@tiptap/react";
import { Plugin } from "@tiptap/pm/state";
import { Fragment, type Node as PMNode } from "@tiptap/pm/model";

/** Return `node` with every descendant taskList's items sorted unchecked-first. */
function sortRecursively(node: PMNode): PMNode {
  if (node.childCount === 0) return node;

  const children: PMNode[] = [];
  node.forEach((child) => children.push(sortRecursively(child)));
  let result = node.copy(Fragment.fromArray(children));

  if (node.type.name === "taskList") {
    const items: PMNode[] = [];
    result.forEach((item) => items.push(item));
    // Array.prototype.sort is stable, so items keep their relative order within
    // the unchecked and checked groups.
    const sorted = [...items].sort(
      (a, b) => (a.attrs.checked ? 1 : 0) - (b.attrs.checked ? 1 : 0),
    );
    result = node.copy(Fragment.fromArray(sorted));
  }

  return result;
}

export const SortCheckedToBottom = Extension.create({
  name: "sortCheckedToBottom",

  addProseMirrorPlugins() {
    return [
      new Plugin({
        appendTransaction: (transactions, _oldState, newState) => {
          if (!transactions.some((t) => t.docChanged)) return null;

          // Find the outermost taskLists and the sorted version of each.
          const targets: { pos: number; size: number; content: Fragment }[] = [];
          newState.doc.descendants((node, pos) => {
            if (node.type.name !== "taskList") return true; // keep looking
            const sorted = sortRecursively(node);
            if (!sorted.eq(node)) {
              targets.push({ pos, size: node.nodeSize, content: sorted.content });
            }
            return false; // nested lists are handled by sortRecursively
          });

          if (targets.length === 0) return null;

          const tr = newState.tr;
          // Apply from the bottom up so earlier positions stay valid.
          for (let i = targets.length - 1; i >= 0; i--) {
            const { pos, size, content } = targets[i];
            tr.replaceWith(pos + 1, pos + size - 1, content);
          }
          return tr.steps.length ? tr : null;
        },
      }),
    ];
  },
});
