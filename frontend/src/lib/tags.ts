import type { CustomerTag } from './api';
import { DEFAULT_TAG_COLOR } from './palette';

export interface TagTallyEntry {
  /** Display name: the most common casing seen for this tag. */
  name: string;
  /** The most common colour key seen for this tag. */
  color: string;
  /** Number of rows (customers or orders) that carry this tag. */
  count: number;
}

/** Lower-cased, trimmed key a tag is grouped by, so "VIP" and "vip" are one tag. */
export function tagKey(name: string): string {
  return name.trim().toLowerCase();
}

/**
 * Tally the tags across a set of rows (each row's tag list), merging case-insensitively by
 * name. The display name is the most common casing, the colour is the most common colour for
 * that name, and the count is the number of ROWS that have the tag (not the number of tag
 * instances), so a row with the same tag twice still counts once. Sorted by name.
 *
 * Pass customers.map(c => c.tags) or orders.map(o => o.customerTags). It runs over whatever
 * rows it is given, so callers pass the whole loaded set to count the whole set.
 */
export function tagTally(rows: CustomerTag[][]): TagTallyEntry[] {
  const groups = new Map<string, { rowCount: number; casings: Map<string, number>; colors: Map<string, number> }>();
  for (const tags of rows) {
    const seen = new Set<string>(); // keys already counted for this row, so one row counts once
    for (const t of tags) {
      const key = tagKey(t.name);
      if (key === '') continue;
      let g = groups.get(key);
      if (!g) { g = { rowCount: 0, casings: new Map(), colors: new Map() }; groups.set(key, g); }
      g.casings.set(t.name, (g.casings.get(t.name) ?? 0) + 1);
      if (t.color) g.colors.set(t.color, (g.colors.get(t.color) ?? 0) + 1);
      if (!seen.has(key)) { seen.add(key); g.rowCount += 1; }
    }
  }
  // Most frequent entry; ties go to the one seen first (Map preserves insertion order).
  const mostCommon = (m: Map<string, number>, fallback: string): string => {
    let best = fallback, bestN = -1;
    for (const [k, n] of m) { if (n > bestN) { best = k; bestN = n; } }
    return best;
  };
  const out: TagTallyEntry[] = [];
  for (const g of groups.values()) {
    out.push({ name: mostCommon(g.casings, ''), color: mostCommon(g.colors, DEFAULT_TAG_COLOR), count: g.rowCount });
  }
  out.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
  return out;
}

/** True when a row's tags include ANY of the selected tag keys (case-insensitive). With no
 *  selection, every row matches, so callers can use it directly in a filter. */
export function matchesAnyTag(rowTags: CustomerTag[], selectedKeys: string[]): boolean {
  if (selectedKeys.length === 0) return true;
  const want = new Set(selectedKeys.map(tagKey));
  return rowTags.some((t) => want.has(tagKey(t.name)));
}
