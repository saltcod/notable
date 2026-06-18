/**
 * Remembers small app preferences between launches — the chosen notes folder
 * and the user's favourites — using the Tauri store plugin (a small JSON file
 * in the app's data dir).
 *
 * Favourites are app metadata, not note content, so they live here rather than
 * in the Markdown. That keeps the `.md` files clean and portable; the trade-off
 * is that favourites are specific to this app (the files themselves don't know
 * they're favourited).
 */

import { load, type Store } from "@tauri-apps/plugin-store";

const STORE_FILE = "notable.json";
const FOLDER_KEY = "notesFolder";
const FAVOURITES_KEY = "favourites";
const FAVOURITES_COLLAPSED_KEY = "favouritesCollapsed";

let storePromise: Promise<Store> | null = null;

function getStore(): Promise<Store> {
  if (!storePromise) {
    storePromise = load(STORE_FILE, { autoSave: true, defaults: {} });
  }
  return storePromise;
}

/** The previously chosen folder, or null on first run. */
export async function getSavedFolder(): Promise<string | null> {
  const store = await getStore();
  return (await store.get<string>(FOLDER_KEY)) ?? null;
}

/** Remember the chosen folder for next launch. */
export async function saveFolder(path: string): Promise<void> {
  const store = await getStore();
  await store.set(FOLDER_KEY, path);
}

/** Forget the chosen folder (used when switching folders). */
export async function clearFolder(): Promise<void> {
  const store = await getStore();
  await store.delete(FOLDER_KEY);
}

/** Favourited note paths from a previous session (empty on first run). */
export async function getSavedFavourites(): Promise<string[]> {
  const store = await getStore();
  return (await store.get<string[]>(FAVOURITES_KEY)) ?? [];
}

/** Persist the set of favourited note paths. */
export async function saveFavourites(paths: string[]): Promise<void> {
  const store = await getStore();
  await store.set(FAVOURITES_KEY, paths);
}

/** Whether the Favourites section was left collapsed. */
export async function getFavouritesCollapsed(): Promise<boolean> {
  const store = await getStore();
  return (await store.get<boolean>(FAVOURITES_COLLAPSED_KEY)) ?? false;
}

/** Remember whether the Favourites section is collapsed. */
export async function saveFavouritesCollapsed(collapsed: boolean): Promise<void> {
  const store = await getStore();
  await store.set(FAVOURITES_COLLAPSED_KEY, collapsed);
}
