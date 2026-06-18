/**
 * Notion-style table handles.
 *
 * When the pointer is over a table, thin "grip" bars appear above each column,
 * to the left of each row, and a corner grip for the whole table. Clicking a
 * grip selects that column/row (by placing the cursor in it) and opens a small
 * popover with the relevant actions. This keeps the controls out of the way
 * while you type — they only show on hover.
 *
 * Grips are positioned by measuring the live table cell geometry and laying an
 * overlay over `.editor-page` (which scrolls together with the table, so the
 * coordinates stay valid without re-measuring on scroll).
 */

import { useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";

const GRIP = 3; // grip bar thickness, px
const COL_LEN = 26; // visible column-handle length (centered over the column)
const ROW_LEN = 18; // visible row-handle length (centered on the row)

interface GripRect {
  index: number;
  left: number;
  top: number;
  width: number;
  height: number;
}
interface Layout {
  cols: GripRect[];
  rows: GripRect[];
  corner: { left: number; top: number };
}
type Menu = { kind: "col" | "row" | "table"; x: number; y: number } | null;

interface Props {
  editor: Editor;
  container: React.RefObject<HTMLDivElement | null>;
}

export function TableControls({ editor, container }: Props) {
  const [layout, setLayout] = useState<Layout | null>(null);
  const [menu, setMenu] = useState<Menu>(null);
  // Only the column/row under the pointer gets a handle (Notion-style).
  const [hover, setHover] = useState<{ col: number | null; row: number | null }>({
    col: null,
    row: null,
  });
  const activeTable = useRef<HTMLTableElement | null>(null);
  const menuOpen = useRef(false);
  menuOpen.current = menu !== null;

  /** Which column (by x) and row (by y) the pointer is over, independent axes. */
  const hitTest = (table: HTMLTableElement, x: number, y: number) => {
    let col: number | null = null;
    let row: number | null = null;
    const cells = table.querySelector("tr")?.children;
    if (cells) {
      for (let i = 0; i < cells.length; i++) {
        const r = cells[i].getBoundingClientRect();
        if (x >= r.left && x <= r.right) {
          col = i;
          break;
        }
      }
    }
    const rws = table.querySelectorAll("tr");
    for (let j = 0; j < rws.length; j++) {
      const r = rws[j].getBoundingClientRect();
      if (y >= r.top && y <= r.bottom) {
        row = j;
        break;
      }
    }
    return { col, row };
  };

  const measure = (table: HTMLTableElement) => {
    const wrap = container.current;
    if (!wrap || !table.isConnected) return null;
    const c = wrap.getBoundingClientRect();
    const t = table.getBoundingClientRect();

    // Short handles centered over each column / row — minimal, Notion-like.
    const headerCells = Array.from(table.querySelector("tr")?.children ?? []);
    const cols: GripRect[] = headerCells.map((cell, i) => {
      const r = cell.getBoundingClientRect();
      const len = Math.max(10, Math.min(COL_LEN, r.width - 8));
      return {
        index: i,
        left: r.left - c.left + (r.width - len) / 2,
        top: t.top - c.top - GRIP - 3,
        width: len,
        height: GRIP,
      };
    });

    const rowEls = Array.from(table.querySelectorAll("tr"));
    const rows: GripRect[] = rowEls.map((row, i) => {
      const r = row.getBoundingClientRect();
      const len = Math.max(10, Math.min(ROW_LEN, r.height - 8));
      return {
        index: i,
        left: t.left - c.left - GRIP - 3,
        top: r.top - c.top + (r.height - len) / 2,
        width: GRIP,
        height: len,
      };
    });

    return { cols, rows, corner: { left: t.left - c.left - GRIP - 3, top: t.top - c.top - GRIP - 3 } };
  };

  const refresh = () => {
    const table = activeTable.current;
    if (table) setLayout(measure(table));
  };

  const hide = () => {
    if (menuOpen.current) return;
    activeTable.current = null;
    setLayout(null);
    setHover({ col: null, row: null });
  };

  // Track which table the pointer is over.
  useEffect(() => {
    const wrap = container.current;
    if (!wrap) return;

    // Keep grips alive across the gutter (top + left) where they actually sit,
    // so the pointer can travel from a cell to a grip without "leaving" the
    // table and dismissing everything.
    const GUTTER = GRIP + 8;
    const onMove = (e: MouseEvent) => {
      if (menuOpen.current) return; // freeze handles while a menu is open
      const x = e.clientX;
      const y = e.clientY;
      const tables = Array.from(wrap.querySelectorAll("table")) as HTMLTableElement[];
      const hit = tables.find((t) => {
        const r = t.getBoundingClientRect();
        return x >= r.left - GUTTER && x <= r.right && y >= r.top - GUTTER && y <= r.bottom;
      });
      if (hit) {
        if (hit !== activeTable.current) {
          activeTable.current = hit;
          setLayout(measure(hit));
        }
        const next = hitTest(hit, x, y);
        setHover((prev) => (prev.col === next.col && prev.row === next.row ? prev : next));
      } else {
        hide();
      }
    };
    const onLeave = () => hide();

    wrap.addEventListener("mousemove", onMove);
    wrap.addEventListener("mouseleave", onLeave);
    return () => {
      wrap.removeEventListener("mousemove", onMove);
      wrap.removeEventListener("mouseleave", onLeave);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-measure when the document changes (column added, resized, etc.).
  useEffect(() => {
    const onUpdate = () => refresh();
    editor.on("update", onUpdate);
    editor.on("selectionUpdate", onUpdate);
    window.addEventListener("resize", onUpdate);
    return () => {
      editor.off("update", onUpdate);
      editor.off("selectionUpdate", onUpdate);
      window.removeEventListener("resize", onUpdate);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);

  // Dismiss the popover on outside click / Escape.
  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest(".tbl-popover")) closeMenu();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeMenu();
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menu]);

  const closeMenu = () => {
    setMenu(null);
    hide();
  };

  /** Put the cursor inside the cell at [rowIndex, colIndex] of the active table. */
  const focusCell = (rowIndex: number, colIndex: number) => {
    const table = activeTable.current;
    if (!table) return;
    const row = table.querySelectorAll("tr")[rowIndex];
    const cell = row?.children[colIndex] as HTMLElement | undefined;
    if (!cell) return;
    try {
      const pos = editor.view.posAtDOM(cell, 0);
      editor.chain().focus().setTextSelection(pos).run();
    } catch {
      /* DOM/pos out of sync — ignore */
    }
  };

  const openColMenu = (grip: GripRect) => {
    focusCell(0, grip.index);
    setMenu({ kind: "col", x: grip.left + grip.width / 2, y: grip.top + grip.height + 2 });
  };
  const openRowMenu = (grip: GripRect) => {
    focusCell(grip.index, 0);
    setMenu({ kind: "row", x: grip.left + grip.width + 2, y: grip.top });
  };
  const openTableMenu = () => {
    focusCell(0, 0);
    const corner = layout?.corner ?? { left: 0, top: 0 };
    setMenu({ kind: "table", x: corner.left + GRIP + 2, y: corner.top + GRIP + 2 });
  };

  const act = (fn: (chain: ReturnType<Editor["chain"]>) => ReturnType<Editor["chain"]>) => {
    fn(editor.chain().focus()).run();
    closeMenu();
  };

  if (!layout) return null;

  return (
    <div className="tbl-controls">
      {/* Only the hovered column's grip */}
      {layout.cols
        .filter((g) => g.index === hover.col)
        .map((g) => (
          <div
            key={`c${g.index}`}
            className="tbl-grip tbl-grip-col"
            style={{ left: g.left, top: g.top, width: g.width, height: g.height }}
            title="Column options"
            onClick={() => openColMenu(g)}
          />
        ))}
      {/* Only the hovered row's grip */}
      {layout.rows
        .filter((g) => g.index === hover.row)
        .map((g) => (
          <div
            key={`r${g.index}`}
            className="tbl-grip tbl-grip-row"
            style={{ left: g.left, top: g.top, width: g.width, height: g.height }}
            title="Row options"
            onClick={() => openRowMenu(g)}
          />
        ))}
      {/* Corner grip → whole-table options */}
      <div
        className="tbl-grip tbl-grip-corner"
        style={{ left: layout.corner.left, top: layout.corner.top, width: GRIP + 2, height: GRIP + 2 }}
        title="Table options"
        onClick={openTableMenu}
      />

      {menu && (
        <div className="tbl-popover" style={{ left: menu.x, top: menu.y }}>
          {menu.kind === "col" && (
            <>
              <button onClick={() => act((c) => c.addColumnBefore())}>Insert left</button>
              <button onClick={() => act((c) => c.addColumnAfter())}>Insert right</button>
              <button className="danger" onClick={() => act((c) => c.deleteColumn())}>
                Delete column
              </button>
            </>
          )}
          {menu.kind === "row" && (
            <>
              <button onClick={() => act((c) => c.addRowBefore())}>Insert above</button>
              <button onClick={() => act((c) => c.addRowAfter())}>Insert below</button>
              <button className="danger" onClick={() => act((c) => c.deleteRow())}>
                Delete row
              </button>
            </>
          )}
          {menu.kind === "table" && (
            <>
              <button onClick={() => act((c) => c.toggleHeaderRow())}>Toggle header row</button>
              <button className="danger" onClick={() => act((c) => c.deleteTable())}>
                Delete table
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
