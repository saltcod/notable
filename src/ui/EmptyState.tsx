/** Shown in the main area when a folder is open but no note is selected. */

import { useStore } from "../app/store";

export function EmptyState() {
  const setPaletteOpen = useStore((s) => s.setPaletteOpen);

  return (
    <div className="empty-state">
      <p className="empty-state-text">Nothing open</p>
      <button className="empty-state-hint" onClick={() => setPaletteOpen(true)}>
        Press <kbd>⌘T</kbd> to search or create a note
      </button>
    </div>
  );
}
