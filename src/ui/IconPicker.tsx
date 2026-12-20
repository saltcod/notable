/**
 * A Notion-style popup for choosing a page's icon from the full Lucide set.
 * Shows a curated set of popular icons by default; typing filters across every
 * Lucide name. Picking one calls onSelect(name); "Remove" clears back to the
 * default page icon (onSelect(null)).
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { DynamicIcon, iconNames } from "lucide-react/dynamic";
import type { LucideName } from "./NoteGlyph";

const ICON_SET = new Set<string>(iconNames);

// A useful starter grid shown before searching. Any name that isn't in the
// installed Lucide version (renames happen) is dropped so nothing renders blank.
const POPULAR = [
  "file-text", "file", "book", "book-open", "notebook-pen", "sticky-note", "newspaper", "scroll",
  "folder", "star", "heart", "flag", "bookmark", "tag", "pin", "paperclip",
  "calendar", "clock", "circle-check", "list-checks", "list-todo", "target", "flame", "hourglass",
  "rocket", "lightbulb", "brain", "sparkles", "zap", "trophy", "gift", "party-popper",
  "code", "terminal", "bug", "cpu", "database", "globe", "link", "git-branch",
  "mail", "message-square", "phone", "users", "user", "building", "map-pin", "compass",
  "coffee", "music", "camera", "image", "film", "mic", "headphones", "gamepad-2",
  "dollar-sign", "shopping-cart", "briefcase", "graduation-cap", "plane", "car", "house", "bed",
  "leaf", "sun", "moon", "cloud", "tree-pine", "mountain", "dog", "cat",
  "pencil", "pen-tool", "paintbrush", "palette", "scissors", "ruler", "hammer", "wrench",
  "settings", "search", "bell", "lock", "key", "shield", "trash-2", "archive",
].filter((n): n is LucideName => ICON_SET.has(n));

export function IconPicker({
  value,
  onSelect,
  onClose,
}: {
  value?: string;
  onSelect: (name: string | null) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    requestAnimationFrame(() => inputRef.current?.focus());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const results = useMemo<LucideName[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return POPULAR;
    return (iconNames as readonly LucideName[]).filter((n) => n.includes(q)).slice(0, 120);
  }, [query]);

  return (
    <>
      <div className="icon-pop-overlay" onMouseDown={onClose} />
      <div className="icon-pop" onMouseDown={(e) => e.stopPropagation()}>
        <div className="icon-pop-head">
          <input
            ref={inputRef}
            className="icon-pop-search"
            placeholder="Search icons…"
            value={query}
            spellCheck={false}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button
            className="icon-pop-remove"
            title="Reset to default page icon"
            onClick={() => {
              onSelect(null);
              onClose();
            }}
          >
            Remove
          </button>
        </div>
        <div className="icon-pop-grid">
          {results.map((name) => (
            <button
              key={name}
              className={`icon-pop-cell ${value === name ? "active" : ""}`}
              title={name}
              onClick={() => {
                onSelect(name);
                onClose();
              }}
            >
              <DynamicIcon name={name} size={18} />
            </button>
          ))}
          {results.length === 0 && <div className="icon-pop-empty">No matching icons</div>}
        </div>
      </div>
    </>
  );
}
