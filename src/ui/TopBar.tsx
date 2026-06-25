/**
 * Slim top bar over the editor. Doubles as the window drag region (the native
 * title bar is hidden) and hosts the sidebar toggle, a folder ▸ title
 * breadcrumb (the title is editable, renaming the file), and the favourite
 * toggle for the open note.
 */

import { useEffect, useState } from "react";
import { useStore, useActiveNote } from "../app/store";
import { useSettings } from "../app/settings";
import { useDebouncedCallback } from "../hooks/useDebouncedCallback";
import { SidebarIcon, StarIcon, SettingsIcon } from "./Icons";

function folderName(path: string | null): string {
  if (!path) return "";
  const parts = path.split("/").filter(Boolean);
  return parts[parts.length - 1] ?? path;
}

export function TopBar() {
  const toggleSidebar = useStore((s) => s.toggleSidebar);
  const sidebarOpen = useStore((s) => s.sidebarOpen);
  const openSettings = useSettings((s) => s.setOpen);
  const folder = useStore((s) => s.folder);
  const changeFolder = useStore((s) => s.changeFolder);
  const renameNote = useStore((s) => s.renameNote);
  const toggleFavourite = useStore((s) => s.toggleFavourite);
  const activeNote = useActiveNote();
  const isFavourite = useStore(
    (s) => !!s.activeNotePath && s.favourites.includes(s.activeNotePath),
  );

  const [title, setTitle] = useState(activeNote?.title ?? "");

  // Re-sync the field when a different note becomes active.
  useEffect(() => {
    setTitle(activeNote?.title ?? "");
  }, [activeNote?.path]);

  // Bind the path at call time so a rename can't land on the wrong note if the
  // user switches notes within the debounce window.
  const debouncedRename = useDebouncedCallback((path: string, value: string) => {
    if (value.trim()) renameNote(path, value);
  }, 600);

  const onTitleChange = (value: string) => {
    setTitle(value);
    if (activeNote) debouncedRename(activeNote.path, value);
  };

  return (
    <header className="topbar" data-tauri-drag-region>
      <button
        className="topbar-button"
        title={sidebarOpen ? "Hide sidebar (⌘B)" : "Show sidebar (⌘B)"}
        onClick={toggleSidebar}
      >
        <SidebarIcon size={17} />
      </button>

      <button className="topbar-folder" title="Change folder" onClick={() => void changeFolder()}>
        {folderName(folder)}
      </button>

      {activeNote && (
        <>
          <span className="topbar-sep" data-tauri-drag-region>/</span>
          <input
            className="topbar-title"
            value={title}
            placeholder="Untitled"
            spellCheck={false}
            size={Math.max(title.length, 4)}
            onChange={(e) => onTitleChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
          />
        </>
      )}

      <span className="topbar-spacer" data-tauri-drag-region />

      {activeNote && (
        <button
          className={`topbar-button topbar-star ${isFavourite ? "on" : ""}`}
          title={isFavourite ? "Remove from favourites" : "Add to favourites"}
          onClick={() => void toggleFavourite(activeNote.path)}
        >
          <StarIcon size={17} filled={isFavourite} />
        </button>
      )}

      <button
        className="topbar-button"
        title="Settings (⌘,)"
        onClick={() => openSettings(true)}
      >
        <SettingsIcon size={17} />
      </button>
    </header>
  );
}
