/**
 * Application state.
 *
 * One small Zustand store coordinates the folder, the in-memory note list, the
 * active note and the two pieces of chrome (palette + sidebar). The folder on
 * disk is the source of truth; this store is a fast, reactive cache of it.
 */

import { create } from "zustand";
import type { Note } from "../types";
import * as fs from "../files/api";
import {
  getSavedFolder,
  saveFolder,
  getSavedFavourites,
  saveFavourites,
  getFavouritesCollapsed,
  saveFavouritesCollapsed,
  getSavedLastOpened,
  saveLastOpened,
  getSavedIcons,
  saveIcons,
} from "../files/folder";

type Status = "starting" | "no-folder" | "loading" | "ready";

/** Matches the default titles given to freshly created notes. */
const UNTITLED = /^Untitled( \d+)?$/;

/**
 * A note is "discardable" if it's an untouched draft — still carrying a default
 * "Untitled" title and with no content. These are swept away when navigated
 * from, and pruned on startup, so empty Untitled files never pile up.
 */
function isDiscardable(note: Note): boolean {
  return UNTITLED.test(note.title) && note.content.trim() === "";
}

interface AppState {
  status: Status;
  folder: string | null;
  notes: Note[];
  activeNotePath: string | null;
  paletteOpen: boolean;
  sidebarOpen: boolean;
  /** Favourited note paths, pinned to the top of the sidebar. */
  favourites: string[];
  /** Whether the Favourites section is collapsed. */
  favouritesCollapsed: boolean;
  /** Note path → epoch-ms last opened in the app; orders the Recent list. */
  lastOpened: Record<string, number>;
  /** Note path → chosen Lucide icon name (kebab-case). */
  noteIcons: Record<string, string>;
  /**
   * Note path → a key stable across renames (unlike the path itself, which
   * changes when the file is renamed). The Editor is keyed off this instead
   * of the path, so typing in the title field doesn't remount it mid-edit
   * and steal focus back to the note body.
   */
  noteKeys: Record<string, string>;
  /** Note awaiting delete confirmation, if any. */
  noteToDelete: { path: string; title: string } | null;

  /** Restore the last folder on launch (or land on the welcome screen). */
  init: () => Promise<void>;
  /** Prompt for a folder, then open it. */
  chooseFolder: () => Promise<void>;
  /** Open `dir`: list notes, start watching, remember it. */
  openFolder: (dir: string) => Promise<void>;
  /** Prompt for a different folder and switch to it (no-op if cancelled). */
  changeFolder: () => Promise<void>;
  /** Re-read the folder from disk (called on external changes). */
  refresh: () => Promise<void>;

  openNote: (path: string) => void;
  /** Create a note titled `title`, open it, and return it. */
  createNote: (title: string) => Promise<Note | null>;
  /** Delete the note at `path` if it's still an untouched, untitled draft. */
  discardIfEmpty: (path: string | null) => Promise<void>;
  /** Stamp a note as opened now (for the Recent list's ordering). */
  recordOpen: (path: string) => void;
  /** Set (or clear, with null) a note's custom icon. */
  setNoteIcon: (path: string, name: string | null) => void;
  /** Save Markdown for the note at `path`. */
  saveNote: (path: string, content: string) => Promise<void>;
  /** Rename a note (changes its filename); keeps it active if it was. */
  renameNote: (path: string, newTitle: string) => Promise<void>;
  /** Delete a note; closes the editor if it was open. */
  deleteNote: (path: string) => Promise<void>;
  /** Ask to delete a note — opens the confirmation modal. */
  requestDeleteNote: (path: string, title: string) => void;
  /** Confirm the pending deletion. */
  confirmDeleteNote: () => Promise<void>;
  /** Dismiss the delete confirmation without deleting. */
  cancelDeleteNote: () => void;
  /** Favourite or unfavourite a note. */
  toggleFavourite: (path: string) => Promise<void>;
  /** Collapse or expand the Favourites section. */
  toggleFavouritesCollapsed: () => Promise<void>;

  setPaletteOpen: (open: boolean) => void;
  toggleSidebar: () => void;
}

export const useStore = create<AppState>((set, get) => ({
  status: "starting",
  folder: null,
  notes: [],
  activeNotePath: null,
  paletteOpen: false,
  sidebarOpen: true,
  favourites: [],
  favouritesCollapsed: false,
  lastOpened: {},
  noteIcons: {},
  noteKeys: {},
  noteToDelete: null,

  init: async () => {
    const saved = await getSavedFolder();
    if (saved) {
      await get().openFolder(saved);
    } else {
      set({ status: "no-folder" });
    }
  },

  chooseFolder: async () => {
    const dir = await fs.pickFolder();
    if (dir) await get().openFolder(dir);
  },

  openFolder: async (dir) => {
    set({ status: "loading", folder: dir });
    try {
      const listed = await fs.listNotes(dir);

      // Sweep empty Untitled drafts left behind by a previous session (e.g. the
      // app was quit with a blank new note open). Done before watching so the
      // deletions don't echo back as external "notes:changed" events.
      const stale = listed.filter(isDiscardable);
      await Promise.all(
        stale.map((n) =>
          fs.deleteNote(n.path).catch((err) => console.error("Failed to prune draft", err)),
        ),
      );
      const notes = stale.length ? listed.filter((n) => !isDiscardable(n)) : listed;

      await fs.watchFolder(dir);
      await saveFolder(dir);

      // Load favourites, pruning any whose file no longer exists.
      const savedFavourites = await getSavedFavourites();
      const favourites = savedFavourites.filter((p) => notes.some((n) => n.path === p));
      if (favourites.length !== savedFavourites.length) await saveFavourites(favourites);
      const favouritesCollapsed = await getFavouritesCollapsed();

      // Load last-opened times, dropping entries for notes that no longer exist.
      const savedOpened = await getSavedLastOpened();
      const livePaths = new Set(notes.map((n) => n.path));
      const lastOpened = Object.fromEntries(
        Object.entries(savedOpened).filter(([p]) => livePaths.has(p)),
      );
      if (Object.keys(lastOpened).length !== Object.keys(savedOpened).length) {
        await saveLastOpened(lastOpened);
      }

      // Load per-note icons, dropping entries for notes that no longer exist.
      const savedIcons = await getSavedIcons();
      const noteIcons = Object.fromEntries(
        Object.entries(savedIcons).filter(([p]) => livePaths.has(p)),
      );
      if (Object.keys(noteIcons).length !== Object.keys(savedIcons).length) {
        await saveIcons(noteIcons);
      }

      set({
        notes,
        favourites,
        favouritesCollapsed,
        lastOpened,
        noteIcons,
        noteKeys: Object.fromEntries(notes.map((n) => [n.path, n.path])),
        status: "ready",
        activeNotePath: notes[0]?.path ?? null,
      });
    } catch (err) {
      console.error("Failed to open folder", err);
      set({ status: "no-folder", folder: null });
    }
  },

  changeFolder: async () => {
    // Prompt for a new folder first; only switch if one is chosen. Cancelling
    // the picker (or re-picking the same folder) leaves the current folder
    // untouched, so the user is never stranded on the welcome screen.
    const dir = await fs.pickFolder();
    if (!dir || dir === get().folder) return;
    await get().discardIfEmpty(get().activeNotePath);
    await fs.unwatchFolder().catch(() => {});
    await get().openFolder(dir);
  },

  refresh: async () => {
    const { folder, activeNotePath, noteKeys: prevNoteKeys } = get();
    if (!folder) return;
    try {
      const notes = await fs.listNotes(folder);
      // Drop the active note if it vanished (deleted/renamed externally).
      const stillActive = notes.some((n) => n.path === activeNotePath);
      const noteKeys = Object.fromEntries(
        notes.map((n) => [n.path, prevNoteKeys[n.path] ?? n.path]),
      );
      set({
        notes,
        noteKeys,
        activeNotePath: stillActive ? activeNotePath : notes[0]?.path ?? null,
      });
    } catch (err) {
      console.error("Failed to refresh notes", err);
    }
  },

  openNote: (path) => {
    const prev = get().activeNotePath;
    set({ activeNotePath: path, paletteOpen: false });
    get().recordOpen(path);
    // Leaving an untouched draft behind discards it.
    if (prev && prev !== path) void get().discardIfEmpty(prev);
  },

  createNote: async (title) => {
    const { folder, activeNotePath: prev } = get();
    if (!folder) return null;
    // Discard the draft we're navigating away from first, so its "Untitled"
    // name is freed for reuse rather than bumping the new note to "Untitled 2".
    if (prev) await get().discardIfEmpty(prev);
    const note = await fs.createNote(folder, title.trim() || "Untitled");
    set((s) => ({
      notes: [note, ...s.notes.filter((n) => n.path !== note.path)],
      activeNotePath: note.path,
      paletteOpen: false,
      noteKeys: { ...s.noteKeys, [note.path]: note.path },
    }));
    get().recordOpen(note.path);
    return note;
  },

  recordOpen: (path) => {
    const lastOpened = { ...get().lastOpened, [path]: Date.now() };
    set({ lastOpened });
    void saveLastOpened(lastOpened);
  },

  setNoteIcon: (path, name) => {
    const noteIcons = { ...get().noteIcons };
    if (name) noteIcons[path] = name;
    else delete noteIcons[path];
    set({ noteIcons });
    void saveIcons(noteIcons);
  },

  discardIfEmpty: async (path) => {
    if (!path) return;
    const note = get().notes.find((n) => n.path === path);
    if (note && isDiscardable(note)) await get().deleteNote(path);
  },

  saveNote: async (path, content) => {
    try {
      const modified = await fs.writeNote(path, content);
      // Keep the in-memory cache (used by search/recents) in step with disk.
      set((s) => ({
        notes: s.notes.map((n) => (n.path === path ? { ...n, content, modified } : n)),
      }));
    } catch (err) {
      console.error("Failed to save note", err);
    }
  },

  renameNote: async (path, newTitle) => {
    const updated = await fs.renameNote(path, newTitle);
    // A rename changes the file path, which is a favourite's identity — remap.
    const remapped = get().favourites.map((p) => (p === path ? updated.path : p));
    if (remapped.some((p, i) => p !== get().favourites[i])) await saveFavourites(remapped);
    // The path is also the key for last-opened time and icon — carry both over.
    const lastOpened = { ...get().lastOpened };
    if (path in lastOpened) {
      lastOpened[updated.path] = lastOpened[path];
      delete lastOpened[path];
      await saveLastOpened(lastOpened);
    }
    const noteIcons = { ...get().noteIcons };
    if (path in noteIcons) {
      noteIcons[updated.path] = noteIcons[path];
      delete noteIcons[path];
      await saveIcons(noteIcons);
    }
    // Carry the stable editor key forward under the new path so the Editor
    // doesn't remount (and steal focus from the title field) mid-rename.
    const noteKeys = { ...get().noteKeys };
    const stableKey = noteKeys[path] ?? path;
    delete noteKeys[path];
    noteKeys[updated.path] = stableKey;
    set((s) => ({
      notes: s.notes.map((n) => (n.path === path ? updated : n)),
      activeNotePath: s.activeNotePath === path ? updated.path : s.activeNotePath,
      favourites: remapped,
      lastOpened,
      noteIcons,
      noteKeys,
    }));
  },

  deleteNote: async (path) => {
    await fs.deleteNote(path);
    const favourites = get().favourites.filter((p) => p !== path);
    if (favourites.length !== get().favourites.length) await saveFavourites(favourites);
    const lastOpened = { ...get().lastOpened };
    if (path in lastOpened) {
      delete lastOpened[path];
      await saveLastOpened(lastOpened);
    }
    const noteIcons = { ...get().noteIcons };
    if (path in noteIcons) {
      delete noteIcons[path];
      await saveIcons(noteIcons);
    }
    const noteKeys = { ...get().noteKeys };
    delete noteKeys[path];
    set((s) => {
      const notes = s.notes.filter((n) => n.path !== path);
      const activeNotePath =
        s.activeNotePath === path ? notes[0]?.path ?? null : s.activeNotePath;
      return { notes, activeNotePath, favourites, lastOpened, noteIcons, noteKeys };
    });
  },

  requestDeleteNote: (path, title) => set({ noteToDelete: { path, title } }),

  confirmDeleteNote: async () => {
    const target = get().noteToDelete;
    if (target) await get().deleteNote(target.path);
    set({ noteToDelete: null });
  },

  cancelDeleteNote: () => set({ noteToDelete: null }),

  toggleFavourite: async (path) => {
    const has = get().favourites.includes(path);
    const favourites = has
      ? get().favourites.filter((p) => p !== path)
      : [...get().favourites, path];
    set({ favourites });
    await saveFavourites(favourites);
  },

  toggleFavouritesCollapsed: async () => {
    const favouritesCollapsed = !get().favouritesCollapsed;
    set({ favouritesCollapsed });
    await saveFavouritesCollapsed(favouritesCollapsed);
  },

  setPaletteOpen: (open) => set({ paletteOpen: open }),
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
}));

/** Selector: the currently open note, if any. */
export function useActiveNote(): Note | null {
  return useStore((s) => s.notes.find((n) => n.path === s.activeNotePath) ?? null);
}

/**
 * Selector: a key for the active note that's stable across renames — use
 * this (not `note.path`) to key/remount the Editor.
 */
export function useActiveNoteKey(): string | null {
  return useStore((s) => (s.activeNotePath ? s.noteKeys[s.activeNotePath] ?? s.activeNotePath : null));
}
