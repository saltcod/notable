/** Tiny, dependency-free SVG icons tuned for a calm, minimal UI. */

interface IconProps {
  size?: number;
  className?: string;
}

function svg(path: React.ReactNode, size = 16) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {path}
    </svg>
  );
}

export const SearchIcon = ({ size }: IconProps) =>
  svg(
    <>
      <circle cx="11" cy="11" r="7" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </>,
    size,
  );

export const PlusIcon = ({ size }: IconProps) =>
  svg(
    <>
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </>,
    size,
  );

export const SidebarIcon = ({ size }: IconProps) =>
  svg(
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <line x1="9" y1="4" x2="9" y2="20" />
    </>,
    size,
  );

export const NoteIcon = ({ size }: IconProps) =>
  svg(
    <>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
    </>,
    size,
  );

export const FolderIcon = ({ size }: IconProps) =>
  svg(
    <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />,
    size,
  );

export const TrashIcon = ({ size }: IconProps) =>
  svg(
    <>
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </>,
    size,
  );

export const LinkIcon = ({ size }: IconProps) =>
  svg(
    <>
      <path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1" />
      <path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1" />
    </>,
    size,
  );

export const CornerEnterIcon = ({ size }: IconProps) =>
  svg(
    <>
      <polyline points="9 10 4 15 9 20" />
      <path d="M20 4v7a4 4 0 0 1-4 4H4" />
    </>,
    size,
  );

export const ChevronIcon = ({ size }: IconProps) =>
  svg(<polyline points="9 6 15 12 9 18" />, size);

export const SettingsIcon = ({ size }: IconProps) =>
  svg(
    <>
      <line x1="4" y1="21" x2="4" y2="14" />
      <line x1="4" y1="10" x2="4" y2="3" />
      <line x1="12" y1="21" x2="12" y2="12" />
      <line x1="12" y1="8" x2="12" y2="3" />
      <line x1="20" y1="21" x2="20" y2="16" />
      <line x1="20" y1="12" x2="20" y2="3" />
      <line x1="1" y1="14" x2="7" y2="14" />
      <line x1="9" y1="8" x2="15" y2="8" />
      <line x1="17" y1="16" x2="23" y2="16" />
    </>,
    size,
  );

export const CogIcon = ({ size }: IconProps) =>
  svg(
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </>,
    size,
  );

/** Brand mark — a fountain-pen nib. Filled in the current text colour, with the
    nib slit and breather hole punched out in the surrounding background. */
export const LogoIcon = ({ size = 24 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path
      d="M12 1.6c2.7 3.3 4.3 6.8 4.3 10.1 0 3.5-1.8 7-4.3 9.8-2.5-2.8-4.3-6.3-4.3-9.8 0-3.3 1.6-6.8 4.3-10.1Z"
      fill="currentColor"
    />
    <line
      x1="12"
      y1="8"
      x2="12"
      y2="17.5"
      stroke="var(--bg-sidebar)"
      strokeWidth="1.4"
      strokeLinecap="round"
    />
    <circle cx="12" cy="6.4" r="0.95" fill="var(--bg-sidebar)" />
  </svg>
);

/** Star — filled when the note is a favourite, outline otherwise. */
export const StarIcon = ({ size = 16, filled = false }: IconProps & { filled?: boolean }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill={filled ? "currentColor" : "none"}
    stroke="currentColor"
    strokeWidth={1.75}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
  </svg>
);

/** "ABC" with a check — the spell-check toggle. */
export const SpellcheckIcon = ({ size }: IconProps) =>
  svg(
    <>
      <path d="M3 13 6.5 4 10 13" />
      <line x1="4.4" y1="9.5" x2="8.6" y2="9.5" />
      <polyline points="12 17 16 21 22 12" />
    </>,
    size,
  );

export const WandIcon = ({ size }: IconProps) =>
  svg(
    <>
      <path d="m3 21 12-12" />
      <path d="m12.5 6.5 5 5" />
      <path d="M19 3v4M17 5h4" />
      <path d="M9 3v3M7.5 4.5h3" />
      <path d="M20 15v3M18.500 16.5h3" />
    </>,
    size,
  );
