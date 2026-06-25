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

      set({
        notes,
        favourites,
        favouritesCollapsed,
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
    const { folder, activeNotePath } = get();
    if (!folder) return;
    try {
      const notes = await fs.listNotes(folder);
      // Drop the active note if it vanished (deleted/renamed externally).
      const stillActive = notes.some((n) => n.path === activeNotePath);
      set({ notes, activeNotePath: stillActive ? activeNotePath : notes[0]?.path ?? null });
    } catch (err) {
      console.error("Failed to refresh notes", err);
    }
  },

  openNote: (path) => {
    const prev = get().activeNotePath;
    set({ activeNotePath: path, paletteOpen: false });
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
    }));
    return note;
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
    set((s) => ({
      notes: s.notes.map((n) => (n.path === path ? updated : n)),
      activeNotePath: s.activeNotePath === path ? updated.path : s.activeNotePath,
      favourites: remapped,
    }));
  },

  deleteNote: async (path) => {
    await fs.deleteNote(path);
    const favourites = get().favourites.filter((p) => p !== path);
    if (favourites.length !== get().favourites.length) await saveFavourites(favourites);
    set((s) => {
      const notes = s.notes.filter((n) => n.path !== path);
      const activeNotePath =
        s.activeNotePath === path ? notes[0]?.path ?? null : s.activeNotePath;
      return { notes, activeNotePath, favourites };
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
