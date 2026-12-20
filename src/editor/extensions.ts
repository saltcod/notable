/**
 * The Tiptap schema for Notable.
 *
 * StarterKit gives us most nodes/marks (paragraph, headings, bold, italic,
 * strike, code, lists, blockquote, code block, horizontal rule). We add the
 * pieces it omits — underline, links, checklists, images, placeholder — and
 * the Markdown extension that lets us read/write `.md` losslessly.
 *
 * The result is fully WYSIWYG: the user edits rich text and never sees syntax.
 */

import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import Link from "@tiptap/extension-link";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import Table from "@tiptap/extension-table";
import TableRow from "@tiptap/extension-table-row";
import TableHeader from "@tiptap/extension-table-header";
import TableCell from "@tiptap/extension-table-cell";
import Placeholder from "@tiptap/extension-placeholder";
import GlobalDragHandle from "tiptap-extension-global-drag-handle";
import { Markdown } from "tiptap-markdown";
import type { Extensions } from "@tiptap/react";
import { FileImage } from "./FileImage";
import { SlashCommands } from "./SlashCommands";
import { SortCheckedToBottom } from "./SortCheckedToBottom";
import { Find } from "./Find";
import { MultiCursor } from "./MultiCursor";

export const editorExtensions: Extensions = [
  StarterKit.configure({
    heading: { levels: [1, 2, 3] },
    codeBlock: { HTMLAttributes: { spellcheck: "false" } },
    // Defensive: if a StarterKit version bundles these, disable so our
    // configured versions below are the single source of truth.
    link: false,
    underline: false,
  } as never),
  Underline,
  Link.configure({
    openOnClick: false, // we open links ourselves to avoid navigating the webview
    autolink: true,
    linkOnPaste: true,
    HTMLAttributes: { rel: "noopener noreferrer" },
  }),
  TaskList,
  TaskItem.configure({ nested: true }),
  SortCheckedToBottom,
  Find,
  MultiCursor,
  Table.configure({ resizable: true }),
  TableRow,
  TableHeader,
  TableCell,
  FileImage.configure({ inline: false, allowBase64: true }),
  Placeholder.configure({
    placeholder: "Start writing, or press “/” for blocks…",
  }),
  SlashCommands,
  // Notion-style handle in the left gutter to grab & reorder whole blocks.
  GlobalDragHandle.configure({
    dragHandleWidth: 20,
    scrollTreshold: 100,
  }),
  Markdown.configure({
    html: false, // keep files clean Markdown, not HTML
    transformPastedText: true,
    transformCopiedText: true,
    linkify: true,
    breaks: true,
  }),
];
