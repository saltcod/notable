/**
 * The Cmd+K launcher — the primary way to navigate Notable.
 *
 * Type to search note titles and content (ranked title-first), use the arrow
 * keys to move, and press Enter to open. When nothing matches, the first row
 * becomes "Create note "query"" so capturing a thought is always one keystroke.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "../app/store";
import { searchNotes } from "./searchIndex";
import type { Note, SearchResult } from "../types";
import { SearchIcon, NoteIcon, PlusIcon, CornerEnterIcon } from "../ui/Icons";

type Item =
  | { kind: "note"; note: Note; subtitle?: string }
  | { kind: "create"; title: string }
  | { kind: "new-page" }
  | { kind: "header"; label: string };

const DAY_MS = 86_400_000;

/**
 * Bucket notes (already sorted newest-first) by how recently they were
 * modified, emitting a section header before each non-empty group. This is
 * what the palette shows before you start typing.
 */
function groupByRecency(notes: Note[]): Item[] {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const weekAgo = startOfToday - 7 * DAY_MS;
  const monthAgo = startOfToday - 30 * DAY_MS;

  const buckets: { label: string; notes: Note[] }[] = [
    { label: "Today", notes: [] },
    { label: "Past week", notes: [] },
    { label: "Past 30 days", notes: [] },
    { label: "Older", notes: [] },
  ];
  for (const note of notes) {
    if (note.modified >= startOfToday) buckets[0].notes.push(note);
    else if (note.modified >= weekAgo) buckets[1].notes.push(note);
    else if (note.modified >= monthAgo) buckets[2].notes.push(note);
    else buckets[3].notes.push(note);
  }

  const items: Item[] = [];
  for (const bucket of buckets) {
    if (!bucket.notes.length) continue;
    items.push({ kind: "header", label: bucket.label });
    for (const note of bucket.notes) items.push({ kind: "note", note });
  }
  return items;
}

const MATCH_LABEL: Record<SearchResult["matchKind"], string> = {
  "exact-title": "Title",
  "prefix-title": "Title",
  "fuzzy-title": "Title",
  content: "In text",
};

export function CommandPalette() {
  const open = useStore((s) => s.paletteOpen);
  const setOpen = useStore((s) => s.setPaletteOpen);
  const notes = useStore((s) => s.notes);
  const openNote = useStore((s) => s.openNote);
  const createNote = useStore((s) => s.createNote);

  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Reset and focus each time the palette opens.
  useEffect(() => {
    if (open) {
      setQuery("");
      setIndex(0);
      // Focus after the open animation frame so the caret lands reliably.
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const items = useMemo<Item[]>(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      // No query: a "New page" action on top, then notes grouped by recency.
      return [{ kind: "new-page" }, ...groupByRecency(notes)];
    }
    const results = searchNotes(notes, trimmed, Date.now());
    const list: Item[] = results.map((r) => ({
      kind: "note",
      note: r.note,
      subtitle: r.matchKind === "content" ? r.excerpt : MATCH_LABEL[r.matchKind],
    }));
    // Offer creation unless a note with this exact title already exists.
    const exists = notes.some((n) => n.title.toLowerCase() === trimmed.toLowerCase());
    if (!exists) list.push({ kind: "create", title: trimmed });
    return list;
  }, [query, notes]);

  // Keep the selection in range — and never resting on a section header — as
  // results change.
  useEffect(() => {
    setIndex((i) => {
      const clamped = Math.min(i, Math.max(0, items.length - 1));
      if (items[clamped] && items[clamped].kind !== "header") return clamped;
      for (let j = clamped; j < items.length; j++) if (items[j].kind !== "header") return j;
      for (let j = clamped; j >= 0; j--) if (items[j]?.kind !== "header") return j;
      return 0;
    });
  }, [items]);

  // Scroll the active row into view.
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-row="${index}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [index]);

  if (!open) return null;

  const activate = (item: Item | undefined) => {
    if (!item) return;
    if (item.kind === "note") openNote(item.note.path);
    else if (item.kind === "create") void createNote(item.title);
    else void createNote("Untitled");
  };

  // Step to the next/previous selectable row, wrapping past section headers.
  const step = (from: number, dir: 1 | -1) => {
    if (!items.length) return 0;
    let i = from;
    for (let n = 0; n < items.length; n++) {
      i = (i + dir + items.length) % items.length;
      if (items[i].kind !== "header") return i;
    }
    return from;
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setIndex((i) => step(i, 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setIndex((i) => step(i, -1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      activate(items[index]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    }
  };

  return (
    <div className="palette-overlay" onMouseDown={() => setOpen(false)}>
      <div className="palette" onMouseDown={(e) => e.stopPropagation()}>
        <div className="palette-input-row">
          <SearchIcon size={18} />
          <input
            ref={inputRef}
            className="palette-input"
            placeholder="Search or create a note…"
            value={query}
            spellCheck={false}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
          />
        </div>

        <div className="palette-results" ref={listRef}>
          {items.length === 0 && <div className="palette-empty">No notes yet</div>}

          {items.map((item, i) =>
            item.kind === "header" ? (
              <div key={`header-${item.label}`} className="palette-section">
                {item.label}
              </div>
            ) : (
            <button
              key={
                item.kind === "note"
                  ? item.note.path
                  : item.kind === "create"
                    ? `create-${item.title}`
                    : "new-page"
              }
              data-row={i}
              className={`palette-row ${i === index ? "active" : ""}`}
              // Use mousemove, not mouseenter: opening the palette under a
              // stationary cursor must not hijack the selection — only a real
              // pointer move should.
              onMouseMove={() => setIndex(i)}
              onClick={() => activate(item)}
            >
              <span className="palette-row-icon">
                {item.kind === "note" ? <NoteIcon size={16} /> : <PlusIcon size={16} />}
              </span>
              <span className="palette-row-text">
                {item.kind === "note" ? (
                  <>
                    <span className="palette-row-title">{item.note.title}</span>
                    {item.subtitle && (
                      <span className="palette-row-subtitle">{item.subtitle}</span>
                    )}
                  </>
                ) : item.kind === "create" ? (
                  <span className="palette-row-title">
                    Create note <strong>“{item.title}”</strong>
                  </span>
                ) : (
                  <span className="palette-row-title">New page</span>
                )}
              </span>
              {i === index && (
                <span className="palette-row-enter">
                  <CornerEnterIcon size={14} />
                </span>
              )}
            </button>
            )
          )}
        </div>
      </div>
    </div>
  );
}
