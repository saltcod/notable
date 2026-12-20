/**
 * Renders a note's icon — a Lucide glyph chosen per note, defaulting to a page.
 * Icons are lazy-loaded by name via Lucide's DynamicIcon, so only the glyphs
 * actually used get bundled/fetched.
 */

import { DynamicIcon } from "lucide-react/dynamic";

/** The fallback icon for notes without a custom one — a page. */
export const DEFAULT_NOTE_ICON = "file-text";

export type LucideName = React.ComponentProps<typeof DynamicIcon>["name"];

export function NoteGlyph({
  name,
  size = 16,
  className,
}: {
  name?: string;
  size?: number;
  className?: string;
}) {
  return (
    <DynamicIcon
      name={(name || DEFAULT_NOTE_ICON) as LucideName}
      size={size}
      className={className}
    />
  );
}
