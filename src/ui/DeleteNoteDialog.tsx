/**
 * Confirmation modal shown before a note is deleted. Deleting removes the file
 * from disk, so we confirm first — Cancel is focused by default and Escape
 * dismisses, keeping the destructive action deliberate.
 */

import { useEffect, useRef } from "react";
import { useStore } from "../app/store";

export function DeleteNoteDialog() {
  const note = useStore((s) => s.noteToDelete);
  const cancel = useStore((s) => s.cancelDeleteNote);
  const confirm = useStore((s) => s.confirmDeleteNote);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!note) return;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        cancel();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [note, cancel]);

  if (!note) return null;

  return (
    <div className="modal-overlay" onMouseDown={cancel}>
      <div
        className="modal"
        role="alertdialog"
        aria-modal="true"
        aria-label="Delete note"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <h2 className="modal-title">Delete note</h2>
        <p className="modal-body">
          Delete <strong>“{note.title}”</strong>? This removes the file from disk and can’t be
          undone.
        </p>
        <div className="modal-actions">
          <button ref={cancelRef} className="modal-btn" onClick={cancel}>
            Cancel
          </button>
          <button className="modal-btn danger" onClick={() => void confirm()}>
            Delete
          </button>
        </div>
      </div>
    </div>
  );
}
