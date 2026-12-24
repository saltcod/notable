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
import { SidebarIcon, StarIcon, SettingsIcon, SpellcheckIcon, WandIcon } from "./Icons";
import { NoteGlyph } from "./NoteGlyph";
import { IconPicker } from "./IconPicker";

function folderName(path: string | null): string {
  if (!path) return "";
  const parts = path.split("/").filter(Boolean);
  return parts[parts.length - 1] ?? path;
}

export function TopBar() {
  const toggleSidebar = useStore((s) => s.toggleSidebar);
  const sidebarOpen = useStore((s) => s.sidebarOpen);
  const openSettings = useSettings((s) => s.setOpen);
  const spellcheck = useSettings((s) => s.settings.spellcheck);
  const updateSetting = useSettings((s) => s.update);
  const folder = useStore((s) => s.folder);
  const changeFolder = useStore((s) => s.changeFolder);
  const renameNote = useStore((s) => s.renameNote);
  const nameNote = useStore((s) => s.nameNote);
  const toggleFavourite = useStore((s) => s.toggleFavourite);
  const noteIcon = useStore((s) => (s.activeNotePath ? s.noteIcons[s.activeNotePath] : undefined));
  const setNoteIcon = useStore((s) => s.setNoteIcon);
  const activeNote = useActiveNote();
  const [pickerOpen, setPickerOpen] = useState(false);
  const isFavourite = useStore(
    (s) => !!s.activeNotePath && s.favourites.includes(s.activeNotePath),
  );

  const [title, setTitle] = useState(activeNote?.title ?? "");
  const [naming, setNaming] = useState(false);
  const [namingError, setNamingError] = useState<string | null>(null);

  // Re-sync the field — and close the icon picker — when a different note
  // becomes active.
  useEffect(() => {
    setTitle(activeNote?.title ?? "");
    setPickerOpen(false);
    setNamingError(null);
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

  const onName = async (path: string) => {
    setNaming(true);
    setNamingError(null);
    try {
      await nameNote(path);
    } catch (err) {
      setNamingError(String(err));
    } finally {
      setNaming(false);
    }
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
          <span className="topbar-icon-wrap">
            <button
              className="topbar-button topbar-note-icon"
              title="Change icon"
              onClick={() => setPickerOpen((o) => !o)}
            >
              <NoteGlyph name={noteIcon} size={18} />
            </button>
            {pickerOpen && (
              <IconPicker
                value={noteIcon}
                onSelect={(name) => setNoteIcon(activeNote.path, name)}
                onClose={() => setPickerOpen(false)}
              />
            )}
          </span>
          <span className="topbar-title-wrap">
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
            {activeNote.content.trim() && (
              <button
                className={`topbar-button topbar-wand ${naming ? "busy" : ""} ${namingError ? "failed" : ""}`}
                title={namingError ? `Couldn't name note: ${namingError}` : "Name from contents"}
                aria-label="Name from contents"
                disabled={naming}
                onClick={() => void onName(activeNote.path)}
              >
                <WandIcon size={16} />
              </button>
            )}
          </span>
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

      {activeNote && (
        <button
          className={`topbar-button topbar-spell ${spellcheck ? "on" : ""}`}
          title={spellcheck ? "Turn spell check off" : "Turn spell check on"}
          aria-pressed={spellcheck}
          onClick={() => updateSetting("spellcheck", !spellcheck)}
        >
          <SpellcheckIcon size={17} />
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
