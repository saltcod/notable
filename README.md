<p align="center">
  <img src="src-tauri/icons/128x128@2x.png" width="128" alt="Notable icon">
</p>

<h1 align="center">Notable</h1>

<p align="center">
  A local-first Mac notes app — the editing of Notion, the search of Raycast,
  the file ownership of Obsidian.<br>
  No accounts, no cloud, no database, no AI.
</p>

Your notes are ordinary Markdown files in a folder you choose. If Notable
disappeared tomorrow, you'd still have a folder of `.md` files.

## Features

- **WYSIWYG Markdown** — headings, lists, task lists, tables, links, images and
  code, with a slash menu and a selection toolbar. You never see the syntax.
- **⌘T search palette** — ranked title-first search; also creates notes.
- **Find in note**, multi-cursor editing, and a context menu with native spell check.
- **Per-note icons** and checklists that sort completed items to the bottom.
- **Light, Dark and Paper themes**, with your choice of font, size, line height and width.
- **Optional git sync** — point a notes folder at a GitHub repo and changes are
  committed and pushed automatically after a few quiet seconds.
- **Live folder watching** — edits made outside the app show up right away.

## Principles

- **The folder is the source of truth.** Every note is a Markdown file on disk.
- **Local first.** No backend server, no sync, no SaaS.
- **Search is the organisation system.** Notes are flat; ⌘K finds anything.
- **Beautiful, calm, keyboard-first.** Write, don't manage.

## Stack

- **Tauri 2** (Rust) — native window + the only code that touches the disk
- **React + TypeScript + Vite** — UI
- **Tiptap** — fully WYSIWYG Markdown editor (you never see syntax)
- **Zustand** — small reactive cache of the folder

## Getting started

Notable is macOS-only for now and there are no prebuilt releases yet, so build it from source.

### Running it

Prerequisites: Node + pnpm, and the Rust toolchain (`rustup`).

```bash
pnpm install
pnpm app          # = tauri dev — launches the desktop app
```

On first launch, choose a notes folder. A ready-made `sample-notes/` folder is
included if you want something to play with.

Other commands:

```bash
pnpm dev          # vite only (web preview of the UI, no filesystem)
pnpm build        # typecheck + build the frontend
pnpm tauri build  # produce a distributable .app
```

## Architecture

```
src/
  app/      App shell + Zustand store (state lives here)
  editor/   Tiptap editor, extension schema, markdown I/O
  files/    The single boundary to disk (Rust commands + folder persistence)
  search/   Ranked in-memory search + the ⌘K command palette
  ui/       Small presentational components (sidebar, top bar, icons, …)
  hooks/    Reusable hooks (debounce, hotkeys, folder watcher)
  types/    Shared domain types
src-tauri/
  src/notes.rs    list / read / write / create / rename / delete commands
  src/watcher.rs  notify-based folder watcher → "notes:changed" events
  src/lib.rs      command + plugin registration
```

### How data flows

1. Rust owns the filesystem. `notes.rs` exposes typed commands; `watcher.rs`
   emits `notes:changed` when files change outside the app.
2. `files/api.ts` is the only place the frontend calls `invoke`.
3. The Zustand store (`app/store.ts`) is an in-memory cache of the folder. The
   editor saves Markdown back to disk on a 400ms debounce; the title input
   renames the file on a 600ms debounce.
4. `search/searchIndex.ts` ranks notes title-first (exact → prefix → fuzzy →
   content); the ⌘K palette drives all navigation and note creation.

### Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| ⌘T | Search / create palette |
| ⌘N | New note |
| ⌘B | Toggle sidebar (stays Bold while the editor is focused) |

## Scope (v1)

Intentionally excluded: AI, tags, folders UI, databases, graph view, backlinks,
templates, sync, collaboration, publishing. Search is the only organisation.

### A note on external edits

When files change on disk, the recents list and search index refresh
automatically. The currently-open note is **not** force-reloaded mid-edit, so
in-progress typing is never clobbered — reopen the note to pull external
changes into the editor.

## Contributing

Issues and pull requests are welcome. Notable is deliberately small, so please
open an issue to discuss anything that touches the v1 scope above before
building it.

## License

[MIT](LICENSE)
