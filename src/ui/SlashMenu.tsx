/**
 * The popup shown when you type "/" in the editor — a Notion-style block menu.
 * Driven entirely by the keyboard: ↑/↓ to move, Enter to choose. The parent
 * Suggestion plugin forwards key events through the imperative `onKeyDown`.
 */

import { forwardRef, useEffect, useImperativeHandle, useState } from "react";
import type { Editor, Range } from "@tiptap/react";

export interface SlashItem {
  title: string;
  hint: string;
  /** Short glyph shown on the left (e.g. "H1", "•", "</>"). */
  icon: string;
  /** Extra search terms so "/todo" finds the checklist, etc. */
  aliases?: string[];
  run: (ctx: { editor: Editor; range: Range }) => void;
}

interface Props {
  items: SlashItem[];
  command: (item: SlashItem) => void;
}

export interface SlashMenuRef {
  onKeyDown: (event: KeyboardEvent) => boolean;
}

export const SlashMenu = forwardRef<SlashMenuRef, Props>(({ items, command }, ref) => {
  const [selected, setSelected] = useState(0);

  useEffect(() => setSelected(0), [items]);

  useImperativeHandle(
    ref,
    () => ({
      onKeyDown: (event) => {
        if (!items.length) return false;
        if (event.key === "ArrowDown") {
          setSelected((s) => (s + 1) % items.length);
          return true;
        }
        if (event.key === "ArrowUp") {
          setSelected((s) => (s - 1 + items.length) % items.length);
          return true;
        }
        if (event.key === "Enter") {
          if (items[selected]) command(items[selected]);
          return true;
        }
        return false;
      },
    }),
    [items, selected, command],
  );

  if (!items.length) {
    return (
      <div className="slash-menu">
        <div className="slash-empty">No matching blocks</div>
      </div>
    );
  }

  return (
    <div className="slash-menu">
      {items.map((item, i) => (
        <button
          key={item.title}
          className={`slash-item ${i === selected ? "active" : ""}`}
          onMouseEnter={() => setSelected(i)}
          onClick={() => command(item)}
        >
          <span className="slash-item-icon">{item.icon}</span>
          <span className="slash-item-text">
            <span className="slash-item-title">{item.title}</span>
            <span className="slash-item-hint">{item.hint}</span>
          </span>
        </button>
      ))}
    </div>
  );
});

SlashMenu.displayName = "SlashMenu";
