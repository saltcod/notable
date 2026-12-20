/** Minimal find-in-note popup: an input plus previous/next arrows (⌘I). */

import { useEffect, useReducer, useRef } from "react";
import type { Editor } from "@tiptap/react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { findState, findStep, setFindQuery } from "../editor/Find";

interface FindBarProps {
  editor: Editor;
  /** Bumped by the parent each time ⌘I is pressed, to (re)focus the input. */
  focusToken: number;
  onClose: () => void;
}

export function FindBar({ editor, focusToken, onClose }: FindBarProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [, rerender] = useReducer((n: number) => n + 1, 0);

  // Re-render when the match list changes (typing in the note, stepping).
  useEffect(() => {
    editor.on("transaction", rerender);
    return () => {
      editor.off("transaction", rerender);
    };
  }, [editor]);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [focusToken]);

  // Clear highlights when the bar goes away.
  useEffect(
    () => () => {
      if (!editor.isDestroyed) setFindQuery(editor, "");
    },
    [editor],
  );

  const s = findState(editor);
  const total = s?.matches.length ?? 0;
  const hasQuery = !!s?.query;

  return (
    <div className="find-bar" role="search">
      <input
        ref={inputRef}
        className="find-input"
        placeholder="Find"
        spellCheck={false}
        defaultValue={s?.query ?? ""}
        onChange={(e) => setFindQuery(editor, e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            findStep(editor, e.shiftKey ? -1 : 1);
          } else if (e.key === "Escape") {
            e.preventDefault();
            onClose();
          }
        }}
      />
      <span className="find-count">
        {hasQuery ? (total ? `${(s?.index ?? 0) + 1}/${total}` : "0") : ""}
      </span>
      <button
        className="find-btn"
        title="Previous (⌘⇧G)"
        disabled={!total}
        onClick={() => findStep(editor, -1)}
      >
        <ChevronUp size={14} />
      </button>
      <button
        className="find-btn"
        title="Next (⌘G)"
        disabled={!total}
        onClick={() => findStep(editor, 1)}
      >
        <ChevronDown size={14} />
      </button>
    </div>
  );
}
