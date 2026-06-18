/**
 * Ranked, in-memory search over notes.
 *
 * Everything lives in memory (notes are small Markdown files), so search is
 * synchronous and instant. Ranking follows a strict priority order so titles
 * always beat content:
 *
 *   1. Exact title match
 *   2. Prefix title match
 *   3. Fuzzy title match (subsequence)
 *   4. Content match
 *
 * Each tier occupies its own score band, so a content match can never outrank
 * a title match. Within a tier we reward tighter matches and recency.
 */

import type { Note, SearchResult } from "../types";

const BAND = {
  exact: 4000,
  prefix: 3000,
  fuzzy: 2000,
  content: 1000,
} as const;

/** Recency contributes a tiny, bounded bonus so ties favour recent notes. */
function recencyBonus(modified: number, now: number): number {
  const days = (now - modified) / 86_400_000;
  // Maps "just now" → ~50 points, fading out over ~2 months.
  return Math.max(0, 50 - days);
}

/**
 * Fuzzy subsequence match: do all characters of `query` appear in `text` in
 * order? Returns a 0..1 tightness score (1 = contiguous), or -1 for no match.
 */
function fuzzyScore(query: string, text: string): number {
  let qi = 0;
  let firstHit = -1;
  let lastHit = -1;
  for (let ti = 0; ti < text.length && qi < query.length; ti++) {
    if (text[ti] === query[qi]) {
      if (firstHit === -1) firstHit = ti;
      lastHit = ti;
      qi++;
    }
  }
  if (qi < query.length) return -1; // not all chars matched
  const span = lastHit - firstHit + 1;
  // Tighter spans (closer to query length) and earlier starts score higher.
  const compactness = query.length / span;
  const earliness = 1 - firstHit / (text.length + 1);
  return compactness * 0.8 + earliness * 0.2;
}

/** Build a short excerpt around the first occurrence of `query` in `content`. */
function excerptFor(content: string, query: string): string {
  const flat = content.replace(/\s+/g, " ").trim();
  const idx = flat.toLowerCase().indexOf(query);
  if (idx === -1) return flat.slice(0, 80);
  const start = Math.max(0, idx - 30);
  const end = Math.min(flat.length, idx + query.length + 50);
  return (start > 0 ? "…" : "") + flat.slice(start, end) + (end < flat.length ? "…" : "");
}

/**
 * Search `notes` for `rawQuery`, returning results best-first.
 * An empty query returns nothing — callers show recents instead.
 */
export function searchNotes(notes: Note[], rawQuery: string, now: number): SearchResult[] {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return [];

  const results: SearchResult[] = [];

  for (const note of notes) {
    const title = note.title.toLowerCase();
    const recency = recencyBonus(note.modified, now);

    if (title === query) {
      results.push({ note, matchKind: "exact-title", score: BAND.exact + recency });
      continue;
    }
    if (title.startsWith(query)) {
      // Shorter titles are closer to an exact match.
      const tightness = query.length / title.length; // 0..1
      results.push({
        note,
        matchKind: "prefix-title",
        score: BAND.prefix + tightness * 100 + recency,
      });
      continue;
    }
    const fuzzy = fuzzyScore(query, title);
    if (fuzzy >= 0) {
      results.push({
        note,
        matchKind: "fuzzy-title",
        score: BAND.fuzzy + fuzzy * 100 + recency,
      });
      continue;
    }
    const contentIdx = note.content.toLowerCase().indexOf(query);
    if (contentIdx !== -1) {
      results.push({
        note,
        matchKind: "content",
        score: BAND.content + recency,
        excerpt: excerptFor(note.content, query),
      });
    }
  }

  results.sort((a, b) => b.score - a.score);
  return results;
}
