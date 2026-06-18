/**
 * Bridges the Rust file watcher to the store: when the folder changes on disk
 * (new/renamed/deleted files from Finder, git, another editor…), we debounce
 * and re-read the folder so the UI stays in sync. Edits to the *open* note are
 * left to the editor to avoid clobbering in-progress typing.
 */

import { useEffect } from "react";
import { onNotesChanged } from "../files/api";
import { useStore } from "../app/store";

export function useFolderWatcher() {
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const debouncedRefresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void useStore.getState().refresh(), 250);
    };

    onNotesChanged(debouncedRefresh).then((fn) => {
      unlisten = fn;
    });

    return () => {
      if (timer) clearTimeout(timer);
      unlisten?.();
    };
  }, []);
}
