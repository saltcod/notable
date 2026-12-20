/**
 * The optional, collapsible sidebar.
 *
 * Favourited notes are pinned to the top in a collapsible "Favourites" section;
 * everything else lives under "Recent" (newest first). Organisation otherwise
 * is intentionally absent — search is the organisation system.
 */

import { useStore } from "../app/store";
import { useSettings } from "../app/settings";
import { NoteGlyph } from "./NoteGlyph";
import type { Note } from "../types";
import {
  SearchIcon,
  PlusIcon,
  TrashIcon,
  StarIcon,
  ChevronIcon,
  CogIcon,
} from "./Icons";

function relativeTime(modified: number, now: number): string {
  const mins = Math.round((now - modified) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(modified).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

interface RowProps {
  note: Note;
  active: boolean;
  favourite: boolean;
  /** Custom Lucide icon name for this note, if any. */
  icon?: string;
  /** When the note was last opened, or its modified time if never opened. */
  recentAt: number;
  now: number;
  onOpen: (path: string) => void;
  onToggleFavourite: (path: string) => void;
  onDelete: (e: React.MouseEvent, path: string, title: string) => void;
}

function NoteRow({
  note,
  active,
  favourite,
  icon,
  recentAt,
  now,
  onOpen,
  onToggleFavourite,
  onDelete,
}: RowProps) {
  return (
    <button
      className={`sidebar-item ${active ? "active" : ""}`}
      onClick={() => onOpen(note.path)}
    >
      <span className="sidebar-item-icon">
        <NoteGlyph name={icon} size={16} />
      </span>
      <span className="sidebar-item-title">{note.title}</span>
      <span className="sidebar-item-time">{relativeTime(recentAt, now)}</span>
      <span className="sidebar-item-actions">
        <span
          className={`sidebar-item-star ${favourite ? "on" : ""}`}
          title={favourite ? "Remove from favourites" : "Add to favourites"}
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavourite(note.path);
          }}
        >
          <StarIcon size={14} filled={favourite} />
        </span>
        <span
          className="sidebar-item-delete"
          title="Delete note"
          onClick={(e) => onDelete(e, note.path, note.title)}
        >
          <TrashIcon size={14} />
        </span>
      </span>
    </button>
  );
}

export function Sidebar() {
  const notes = useStore((s) => s.notes);
  const activePath = useStore((s) => s.activeNotePath);
  const favourites = useStore((s) => s.favourites);
  const favouritesCollapsed = useStore((s) => s.favouritesCollapsed);
  const lastOpened = useStore((s) => s.lastOpened);
  const noteIcons = useStore((s) => s.noteIcons);
  const openNote = useStore((s) => s.openNote);
  const requestDeleteNote = useStore((s) => s.requestDeleteNote);
  const createNote = useStore((s) => s.createNote);
  const toggleFavourite = useStore((s) => s.toggleFavourite);
  const toggleFavouritesCollapsed = useStore((s) => s.toggleFavouritesCollapsed);
  const setPaletteOpen = useStore((s) => s.setPaletteOpen);
  const openSettings = useSettings((s) => s.setOpen);

  const now = Date.now();
  const favouriteSet = new Set(favourites);

  // The time a note "counts as recent": when it was last opened in the app, or
  // its file modified time if it's never been opened here.
  const recentAt = (note: Note) => lastOpened[note.path] ?? note.modified;

  // Pinned favourites first, the rest under Recent — both ordered most-recently-
  // opened first (falling back to modified time for notes not yet opened here).
  const byRecency = (a: Note, b: Note) => recentAt(b) - recentAt(a);
  const favouriteNotes = notes.filter((n) => favouriteSet.has(n.path)).sort(byRecency);
  const recentNotes = notes.filter((n) => !favouriteSet.has(n.path)).sort(byRecency);

  const onDelete = (e: React.MouseEvent, path: string, title: string) => {
    e.stopPropagation();
    requestDeleteNote(path, title);
  };

  const rowProps = (note: Note) => ({
    note,
    active: note.path === activePath,
    favourite: favouriteSet.has(note.path),
    icon: noteIcons[note.path],
    recentAt: recentAt(note),
    now,
    onOpen: openNote,
    onToggleFavourite: (p: string) => void toggleFavourite(p),
    onDelete,
  });

  return (
    <aside className="sidebar">
      <div className="sidebar-header" data-tauri-drag-region>
        <span className="sidebar-logo-text">notable</span>
      </div>
      <div className="sidebar-actions">
        <button className="sidebar-action" onClick={() => setPaletteOpen(true)}>
          <SearchIcon size={15} />
          <span>Search</span>
          <kbd>⌘K</kbd>
        </button>
        <button
          className="sidebar-action sidebar-action-icon"
          title="New note (⌘N)"
          onClick={() => void createNote("Untitled")}
        >
          <PlusIcon size={16} />
        </button>
      </div>

      <nav className="sidebar-list">
        {favouriteNotes.length > 0 && (
          <>
            <button
              className="sidebar-section-toggle"
              onClick={() => void toggleFavouritesCollapsed()}
            >
              <span className={`sidebar-chevron ${favouritesCollapsed ? "" : "open"}`}>
                <ChevronIcon size={12} />
              </span>
              Favourites
            </button>
            {!favouritesCollapsed &&
              favouriteNotes.map((note) => <NoteRow key={note.path} {...rowProps(note)} />)}
          </>
        )}

        <div className="sidebar-section-label">Recent</div>
        {recentNotes.length === 0 && favouriteNotes.length === 0 && (
          <div className="sidebar-empty">No notes yet</div>
        )}
        {recentNotes.map((note) => (
          <NoteRow key={note.path} {...rowProps(note)} />
        ))}
      </nav>

      <div className="sidebar-footer">
        <button className="sidebar-footer-btn" onClick={() => openSettings(true)}>
          <CogIcon size={16} />
          <span>Settings</span>
          <kbd>⌘,</kbd>
        </button>
      </div>
    </aside>
  );
}
