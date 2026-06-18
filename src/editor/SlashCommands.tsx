/**
 * The "/" slash command — a Tiptap extension built on the Suggestion utility.
 *
 * Typing "/" opens a block menu (headings, lists, checklist, quote, code,
 * divider, image). Choosing an item deletes the "/query" text and runs the
 * block command, so it feels exactly like Notion. The menu is positioned with
 * tippy and rendered with React via ReactRenderer.
 */

import { Extension, ReactRenderer, type Editor } from "@tiptap/react";
import Suggestion, { type SuggestionProps, type SuggestionKeyDownProps } from "@tiptap/suggestion";
import tippy, { type Instance } from "tippy.js";
import { SlashMenu, type SlashItem, type SlashMenuRef } from "../ui/SlashMenu";
import { useStore } from "../app/store";
import { pickImageFile, importImage } from "../files/api";

async function insertImageFromPicker(editor: Editor) {
  const folder = useStore.getState().folder;
  if (!folder) return;
  const src = await pickImageFile();
  if (!src) return;
  try {
    const relPath = await importImage(folder, src);
    editor.chain().focus().setImage({ src: relPath }).run();
  } catch (err) {
    console.error("Failed to import image", err);
  }
}

const COMMANDS: SlashItem[] = [
  {
    title: "Text",
    hint: "Plain paragraph",
    icon: "¶",
    aliases: ["paragraph", "body"],
    run: ({ editor, range }) => editor.chain().focus().deleteRange(range).setParagraph().run(),
  },
  {
    title: "Heading 1",
    hint: "Large section heading",
    icon: "H1",
    aliases: ["h1", "title"],
    run: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).toggleHeading({ level: 1 }).run(),
  },
  {
    title: "Heading 2",
    hint: "Medium section heading",
    icon: "H2",
    aliases: ["h2"],
    run: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).toggleHeading({ level: 2 }).run(),
  },
  {
    title: "Heading 3",
    hint: "Small section heading",
    icon: "H3",
    aliases: ["h3"],
    run: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).toggleHeading({ level: 3 }).run(),
  },
  {
    title: "Bullet List",
    hint: "Unordered list",
    icon: "•",
    aliases: ["ul", "unordered", "bullets"],
    run: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).toggleBulletList().run(),
  },
  {
    title: "Numbered List",
    hint: "Ordered list",
    icon: "1.",
    aliases: ["ol", "ordered", "numbers"],
    run: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).toggleOrderedList().run(),
  },
  {
    title: "Checklist",
    hint: "To-do list",
    icon: "☑",
    aliases: ["todo", "task", "check"],
    run: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).toggleTaskList().run(),
  },
  {
    title: "Quote",
    hint: "Blockquote",
    icon: "❝",
    aliases: ["blockquote", "citation"],
    run: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).toggleBlockquote().run(),
  },
  {
    title: "Code",
    hint: "Code block",
    icon: "</>",
    aliases: ["code", "pre", "snippet"],
    run: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).toggleCodeBlock().run(),
  },
  {
    title: "Table",
    hint: "3×3 with a header row",
    icon: "▦",
    aliases: ["grid", "rows", "columns"],
    run: ({ editor, range }) =>
      editor
        .chain()
        .focus()
        .deleteRange(range)
        .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
        .run(),
  },
  {
    title: "Divider",
    hint: "Horizontal rule",
    icon: "—",
    aliases: ["hr", "rule", "separator"],
    run: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).setHorizontalRule().run(),
  },
  {
    title: "Image",
    hint: "Insert from a file",
    icon: "▣",
    aliases: ["img", "photo", "picture"],
    run: ({ editor, range }) => {
      editor.chain().focus().deleteRange(range).run();
      void insertImageFromPicker(editor);
    },
  },
];

function filterCommands(query: string): SlashItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return COMMANDS;
  return COMMANDS.filter((item) => {
    const haystack = [item.title, ...(item.aliases ?? [])].join(" ").toLowerCase();
    return haystack.includes(q);
  });
}

function renderSlashMenu() {
  let component: ReactRenderer<SlashMenuRef, { items: SlashItem[]; command: (i: SlashItem) => void }>;
  let popup: Instance[] = [];

  return {
    onStart: (props: SuggestionProps<SlashItem>) => {
      component = new ReactRenderer(SlashMenu, { props, editor: props.editor });
      if (!props.clientRect) return;
      popup = tippy("body", {
        getReferenceClientRect: props.clientRect as () => DOMRect,
        appendTo: () => document.body,
        content: component.element,
        showOnCreate: true,
        interactive: true,
        trigger: "manual",
        placement: "bottom-start",
        maxWidth: "none",
      });
    },
    onUpdate: (props: SuggestionProps<SlashItem>) => {
      component.updateProps(props);
      if (props.clientRect) {
        popup[0]?.setProps({ getReferenceClientRect: props.clientRect as () => DOMRect });
      }
    },
    onKeyDown: (props: SuggestionKeyDownProps) => {
      if (props.event.key === "Escape") {
        popup[0]?.hide();
        return true;
      }
      return component.ref?.onKeyDown(props.event) ?? false;
    },
    onExit: () => {
      popup[0]?.destroy();
      component?.destroy();
    },
  };
}

export const SlashCommands = Extension.create({
  name: "slashCommands",

  addProseMirrorPlugins() {
    return [
      Suggestion<SlashItem>({
        editor: this.editor,
        char: "/",
        startOfLine: false,
        allowSpaces: false,
        items: ({ query }) => filterCommands(query),
        command: ({ editor, range, props }) => props.run({ editor, range }),
        render: renderSlashMenu,
      }),
    ];
  },
});
