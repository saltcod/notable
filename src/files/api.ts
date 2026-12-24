/**
 * Thin typed wrappers around the Rust filesystem commands and Tauri plugins.
 *
 * This is the single boundary between the React app and the disk. Nothing else
 * in the frontend should call `invoke` directly — it imports from here.
 */

import { invoke } from "@tauri-apps/api/core";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { openUrl, revealItemInDir } from "@tauri-apps/plugin-opener";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { Note } from "../types";

/** List every Markdown note in `dir`, newest first, contents loaded. */
export function listNotes(dir: string): Promise<Note[]> {
  return invoke<Note[]>("list_notes", { dir });
}

/** Re-read a single note from disk. */
export function readNote(path: string): Promise<Note> {
  return invoke<Note>("read_note", { path });
}

/** Persist Markdown to disk; resolves with the new modified time (ms). */
export function writeNote(path: string, content: string): Promise<number> {
  return invoke<number>("write_note", { path, content });
}

/** Create a new empty note titled `title` inside `dir`. */
export function createNote(dir: string, title: string): Promise<Note> {
  return invoke<Note>("create_note", { dir, title });
}

/** Rename a note (changes its filename). Returns the updated metadata. */
export function renameNote(path: string, newTitle: string): Promise<Note> {
  return invoke<Note>("rename_note", { path, newTitle });
}

/** Ask the on-device model for a title. Rejects if it isn't available. */
export function suggestTitle(content: string): Promise<string> {
  return invoke<string>("suggest_title", { content });
}

/** Delete a note from disk. */
export function deleteNote(path: string): Promise<void> {
  return invoke("delete_note", { path });
}

/**
 * Save image bytes into `<folder>/images/`, returning the path relative to the
 * folder (e.g. `images/image-123.png`) for use in Markdown.
 */
export function saveImage(folder: string, data: Uint8Array, ext: string): Promise<string> {
  return invoke<string>("save_image", { folder, data: Array.from(data), ext });
}

/** Copy an existing image file into `<folder>/images/`; returns the rel path. */
export function importImage(folder: string, src: string): Promise<string> {
  return invoke<string>("import_image", { folder, src });
}

/** Native picker for an image file; resolves to the chosen path or null. */
export async function pickImageFile(): Promise<string | null> {
  const result = await openDialog({
    multiple: false,
    title: "Choose an image",
    filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp"] }],
  });
  return typeof result === "string" ? result : null;
}

/** Start watching `dir` for external file changes. */
export function watchFolder(dir: string): Promise<void> {
  return invoke("watch_folder", { dir });
}

/** Stop watching the current folder. */
export function unwatchFolder(): Promise<void> {
  return invoke("unwatch_folder");
}

/** Subscribe to "the folder changed on disk" events. Returns an unlisten fn. */
export function onNotesChanged(handler: () => void): Promise<UnlistenFn> {
  return listen("notes:changed", () => handler());
}

/** Git sync state for a folder, as shown on the settings page. */
export interface SyncStatus {
  /** `owner/name` for GitHub, otherwise the remote URL; null when not syncing. */
  repo: string | null;
  /** The repo's GitHub page, when it's on GitHub. */
  webUrl: string | null;
  syncing: boolean;
  /** Why the last sync failed, if it did. */
  error: string | null;
  /** Time of the newest commit on the remote (ms since epoch). */
  lastPushed: number | null;
  /** Local commits not yet on the remote. */
  pending: number;
}

/** Read the git sync status for `dir`. */
export function getSyncStatus(dir: string): Promise<SyncStatus> {
  return invoke<SyncStatus>("git_sync_status", { dir });
}

/**
 * Point `dir` at a repo (`owner/name` or a git URL; empty stops syncing),
 * creating a git repo for the folder if it doesn't have one.
 */
export function setSyncRepo(dir: string, repo: string): Promise<SyncStatus> {
  return invoke<SyncStatus>("set_git_repo", { dir, repo });
}

/** Commit and push the open folder right away. */
export function syncNow(): Promise<void> {
  return invoke("git_sync_now");
}

/** Subscribe to "sync status may have changed" events. */
export function onSyncChanged(handler: () => void): Promise<UnlistenFn> {
  return listen("gitsync:changed", () => handler());
}

/** Show the native folder picker; resolves to the chosen path or null. */
export async function pickFolder(): Promise<string | null> {
  const result = await openDialog({
    directory: true,
    multiple: false,
    title: "Choose your notes folder",
  });
  return typeof result === "string" ? result : null;
}

/** Open an external link in the user's default browser. */
export function openExternal(url: string): Promise<void> {
  return openUrl(url);
}

/** Reveal a file in Finder (selects it in its containing folder). */
export function revealInFinder(path: string): Promise<void> {
  return revealItemInDir(path);
}
