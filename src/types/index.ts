/**
 * Core domain types for Notable.
 *
 * A note is nothing more than a Markdown file on disk. Its `path` is its
 * identity, its `title` is the filename, and `content` is the raw Markdown.
 */

export interface Note {
  /** Absolute path to the `.md` file — stable identity of the note. */
  path: string;
  /** Display title, derived from the filename (no extension). */
  title: string;
  /** Last-modified time, milliseconds since the Unix epoch. */
  modified: number;
  /** Raw Markdown contents of the file. */
  content: string;
}

/** A search hit, carrying the note plus why/how strongly it matched. */
export interface SearchResult {
  note: Note;
  /** Higher is a better match. */
  score: number;
  /** Which field produced the match — drives the result subtitle. */
  matchKind: "exact-title" | "prefix-title" | "fuzzy-title" | "content";
  /** A short content excerpt for content matches. */
  excerpt?: string;
}
