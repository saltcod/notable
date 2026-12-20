/**
 * Column widths (from dragging a table's resize handles) live only on the
 * `colwidth` attribute of `tableCell`/`tableHeader` nodes in the live
 * ProseMirror doc — plain Markdown tables have no syntax for per-column
 * pixel widths, so `tiptap-markdown` silently drops them on save.
 *
 * To make a resize stick across reopening a note, we smuggle the widths
 * through as an HTML comment right after the table:
 *
 *   | Day | Sleep |
 *   | --- | --- |
 *   | Fri | Vancouver |
 *   <!-- colwidths: 120,340 -->
 *
 * On save we scan the doc for tables and splice a comment after each
 * matching block in the serialized Markdown. On load we strip those
 * comments back out and reapply the widths to the freshly parsed doc.
 *
 * This only covers tables tiptap-markdown itself renders as pipe syntax
 * (single paragraph per cell, no col/rowspan) — anything fancier already
 * falls back to a raw HTML block and never had a comment to restore.
 */

import type { Editor } from "@tiptap/react";
import type { Node as PMNode } from "@tiptap/pm/model";

const COLWIDTHS_COMMENT = /^<!--\s*colwidths:\s*([\d,\s]+?)\s*-->$/;

function isMarkdownSerializable(table: PMNode): boolean {
  const rows: PMNode[] = [];
  table.forEach((row) => rows.push(row));
  const [firstRow, ...bodyRows] = rows;
  if (!firstRow) return false;

  const rowOk = (row: PMNode, headerExpected: boolean) => {
    let ok = true;
    row.forEach((cell) => {
      const isHeader = cell.type.name === "tableHeader";
      const hasSpan = (cell.attrs.colspan ?? 1) > 1 || (cell.attrs.rowspan ?? 1) > 1;
      const wrongKind = headerExpected ? !isHeader : isHeader;
      if (wrongKind || hasSpan || cell.childCount > 1) ok = false;
    });
    return ok;
  };

  return rowOk(firstRow, true) && bodyRows.every((row) => rowOk(row, false));
}

/** Per-column widths from a table's first row, or null if none are set. */
function extractColwidths(table: PMNode): number[] | null {
  const firstRow = table.firstChild;
  if (!firstRow) return null;
  const widths: number[] = [];
  let hasWidth = false;
  firstRow.forEach((cell) => {
    const width = (cell.attrs.colwidth as (number | null)[] | null)?.[0] ?? 0;
    if (width) hasWidth = true;
    widths.push(width);
  });
  return hasWidth ? widths : null;
}

/** Line ranges (inclusive) of GFM pipe-table blocks in a Markdown string. */
function findTableBlocks(lines: string[]): { start: number; end: number }[] {
  const blocks: { start: number; end: number }[] = [];
  let i = 0;
  while (i < lines.length) {
    const header = lines[i];
    const delimiter = lines[i + 1];
    if (
      header?.trimStart().startsWith("|") &&
      delimiter !== undefined &&
      /^\s*\|(\s*:?-+:?\s*\|)+\s*$/.test(delimiter)
    ) {
      let end = i + 1;
      let j = i + 2;
      while (j < lines.length && lines[j].trimStart().startsWith("|")) {
        end = j;
        j++;
      }
      blocks.push({ start: i, end });
      i = j;
    } else {
      i++;
    }
  }
  return blocks;
}

/** Insert a `colwidths` comment after each resized table in serialized Markdown. */
export function embedColwidths(markdown: string, doc: PMNode): string {
  const tables: PMNode[] = [];
  doc.descendants((node) => {
    if (node.type.name === "table") tables.push(node);
  });
  if (!tables.length) return markdown;

  const serializableTables = tables.filter(isMarkdownSerializable);
  const lines = markdown.split("\n");
  const blocks = findTableBlocks(lines);
  if (blocks.length !== serializableTables.length) return markdown; // mismatch — leave as-is

  const insertions = new Map<number, string>(); // line index -> comment to insert after it
  blocks.forEach((block, i) => {
    const widths = extractColwidths(serializableTables[i]);
    if (widths) insertions.set(block.end, `<!-- colwidths: ${widths.join(",")} -->`);
  });
  if (!insertions.size) return markdown;

  const out: string[] = [];
  lines.forEach((line, i) => {
    out.push(line);
    const comment = insertions.get(i);
    if (comment) out.push(comment);
  });
  return out.join("\n");
}

/** Strip `colwidths` comments back out, returning the widths in document order. */
export function extractColwidthComments(markdown: string): {
  cleanMarkdown: string;
  widthsList: number[][];
} {
  const lines = markdown.split("\n");
  const widthsList: number[][] = [];
  const out: string[] = [];
  for (const line of lines) {
    const match = COLWIDTHS_COMMENT.exec(line.trim());
    const prev = out[out.length - 1];
    if (match && prev?.trimStart().startsWith("|")) {
      const widths = match[1]
        .split(",")
        .map((n) => parseInt(n.trim(), 10))
        .filter((n) => Number.isFinite(n) && n > 0);
      if (widths.length) widthsList.push(widths);
      continue;
    }
    out.push(line);
  }
  return { cleanMarkdown: out.join("\n"), widthsList };
}

/** Reapply widths captured on load to the tables the parser just produced. */
export function applyColwidths(editor: Editor, widthsList: number[][]): void {
  if (!widthsList.length) return;

  const tables: { node: PMNode; pos: number }[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "table") tables.push({ node, pos });
  });
  const serializableTables = tables.filter((t) => isMarkdownSerializable(t.node));
  if (serializableTables.length !== widthsList.length) return; // mismatch — skip

  const tr = editor.state.tr;
  serializableTables.forEach(({ node: table, pos: tablePos }, i) => {
    const widths = widthsList[i];
    table.forEach((row, rowOffset) => {
      let col = 0;
      row.forEach((cell, cellOffset) => {
        const span = (cell.attrs.colspan as number | undefined) ?? 1;
        const width = widths[col];
        if (width) {
          const cellPos = tablePos + 2 + rowOffset + cellOffset;
          tr.setNodeMarkup(cellPos, undefined, {
            ...cell.attrs,
            colwidth: Array(span).fill(width),
          });
        }
        col += span;
      });
    });
  });

  if (tr.docChanged) editor.view.dispatch(tr.setMeta("addToHistory", false));
}
