<p align="center">
  <img src="src-tauri/icons/128x128@2x.png" width="128" alt="Notable icon">
</p>

<h1 align="center">Notable</h1>

<p align="center">
  <strong>For people who reinstall Obsidian every six months.</strong>
</p>

<p align="center">
  A files-first Mac notes app. The editing of Notion, the search of Raycast,
  the file ownership of Obsidian.<br>
</p>

<p align="center">
  <img src="docs/screenshot.jpg" width="860" alt="Notable showing the sample notes folder">
</p>

Just like Obsidian, your notes are plain Markdown files in a folder you choose.

## Features

- **WYSIWYG Markdown** with tables, task lists, a slash menu and a selection toolbar
- **⌘K search**, ranked title-first, also creates notes
- **Automatic titles** for untitled notes, from Apple's on-device model (macOS 26+, Apple Intelligence on)
- **Multi-cursor editing**, can't live without that!
- **Light, Dark and Paper** themes; your choice of font, size and width
- **Optional git sync** to a GitHub repo, committed automatically

## Download

Grab the latest `.dmg` from [Releases](https://github.com/saltcod/notable/releases/latest) (Apple Silicon, macOS).
The app isn't notarized yet, so on first launch right-click it and choose **Open**, or run `xattr -cr /Applications/Notable.app`.

## Build from source

You need Node, pnpm and [Rust](https://rustup.rs).

```bash
pnpm install
pnpm app            # launch in dev mode
pnpm tauri build    # build a .app
```

On first launch, pick a notes folder. Choose `sample-notes/` to explore a ready-made set of notes that show off what the editor can do, or pick any folder of Markdown files.

## Built with

[Tauri 2](https://tauri.app) (Rust) · React + TypeScript + Vite · [Tiptap](https://tiptap.dev) · Zustand.
Rust owns the filesystem; the frontend talks to it through `src/files/api.ts`.

## License

[MIT](LICENSE)
