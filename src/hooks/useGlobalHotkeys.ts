/**
 * App-wide keyboard shortcuts, keyboard-first by design:
 *   ⌘T / ⌘K       toggle the search/create palette
 *   ⌘N            new note
 *   ⌘R            reload the window
 *   ⌘B            toggle the sidebar (but stays Bold while the editor is focused)
 *   ⌘⌥⇧↑          reveal the current note in Finder
 */

import { useEffect } from "react";
import { useStore } from "../app/store";
import { useSettings } from "../app/settings";
import { revealInFinder } from "../files/api";

export function useGlobalHotkeys() {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;

      const key = e.key.toLowerCase();

      if (key === "r" && !e.shiftKey && !e.altKey) {
        // ⌘R — reload the window, like a browser refresh. Handled before the
        // "ready" guard so it works even if the app is stuck loading.
        e.preventDefault();
        window.location.reload();
        return;
      }

      const { status } = useStore.getState();
      if (status !== "ready") return;
      if (key === ",") {
        // ⌘, — open settings (the macOS convention).
        e.preventDefault();
        useSettings.getState().setOpen(true);
        return;
      }
      if (e.altKey && e.shiftKey && key === "arrowup") {
        // ⌘⌥⇧↑ — reveal the active note in Finder.
        e.preventDefault();
        const { activeNotePath } = useStore.getState();
        if (activeNotePath) void revealInFinder(activeNotePath);
        return;
      }
      if (key === "t" || key === "k") {
        e.preventDefault();
        const { paletteOpen, setPaletteOpen } = useStore.getState();
        setPaletteOpen(!paletteOpen);
      } else if (key === "n") {
        e.preventDefault();
        void useStore.getState().createNote("Untitled");
      } else if (key === "b") {
        // ⌘B toggles the sidebar — but while writing, defer to the editor so
        // it keeps ⌘B for bold.
        const el = document.activeElement;
        if (el instanceof HTMLElement && el.isContentEditable) return;
        e.preventDefault();
        useStore.getState().toggleSidebar();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
