/**
 * One date-range vocabulary for the whole app (merchant and admin), shared by the
 * DateRangeControl and by every screen that filters by date. A value is a preset
 * plus, for Custom, the two chosen dates. The control and the screens both resolve
 * a value to a concrete [from, to] calendar range here, so the dates shown on the
 * trigger always match what is filtered.
 *
 * Dates are local 'YYYY-MM-DD' strings. Ranges are inclusive of both ends. The
 * "All time" preset resolves to an empty, unbounded range.
 */

export type RangePreset =
  | 'today' | 'yesterday' | '7d' | '30d' | 'month' | 'last_month' | 'custom' | 'all';

export interface DateRangeValue {
  preset: RangePreset;
  /** Custom start, 'YYYY-MM-DD'. Empty for non-custom presets. */
  from: string;
  /** Custom end, 'YYYY-MM-DD'. Empty for non-custom presets. */
  to: string;
}

/** A resolved calendar range, both 'YYYY-MM-DD' inclusive; both empty for All time. */
export interface ResolvedRange { from: string; to: string; }

/** The guideline option order. "All time" is added only where a screen asks for it. */
export const STANDARD_PRESETS: RangePreset[] = [
  'today', 'yesterday', '7d', '30d', 'month', 'last_month', 'custom',
];

export const RANGE_PRESET_LABEL: Record<RangePreset, string> = {
  today: 'Today',
  yesterday: 'Yesterday',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  month: 'This month',
  last_month: 'Last month',
  custom: 'Pick dates',
  all: 'All time',
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Local-time 'YYYY-MM-DD' for a Date (not toISOString, which can shift a day). */
export function toYmd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function parseYmd(s: string): [number, number, number] | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** A single date as day, short month, year: "2 Dec 2026". Never an em dash. */
export function formatDay(ymd: string): string {
  const p = parseYmd(ymd);
  if (!p) return '';
  const [y, m, d] = p;
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/**
 * A range as "2 Dec to 8 Dec 2026" (year once when both ends share it; a single
 * day collapses to "8 Dec 2026"). Falls back to both full dates across years.
 * The separator is the word "to", never an em dash.
 */
export function formatRange(from: string, to: string): string {
  if (!from || !to) return '';
  if (from === to) return formatDay(from);
  const a = parseYmd(from);
  const b = parseYmd(to);
  if (!a || !b) return '';
  if (a[0] === b[0]) return `${a[2]} ${MONTHS[a[1] - 1]} to ${b[2]} ${MONTHS[b[1] - 1]} ${b[0]}`;
  return `${formatDay(from)} to ${formatDay(to)}`;
}

function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

/**
 * Resolve a value to a concrete inclusive [from, to] calendar range relative to
 * `now` (today). "All time" resolves to empty bounds; "Custom" passes its own
 * dates through unchanged. "Last 7 days" on 8 Dec is 2 Dec to 8 Dec (7 days
 * including today), matching the guideline.
 */
export function resolveRange(value: DateRangeValue, now: Date = new Date()): ResolvedRange {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  switch (value.preset) {
    case 'today':
      return { from: toYmd(today), to: toYmd(today) };
    case 'yesterday': {
      const y = addDays(today, -1);
      return { from: toYmd(y), to: toYmd(y) };
    }
    case '7d':
      return { from: toYmd(addDays(today, -6)), to: toYmd(today) };
    case '30d':
      return { from: toYmd(addDays(today, -29)), to: toYmd(today) };
    case 'month':
      return { from: toYmd(new Date(today.getFullYear(), today.getMonth(), 1)), to: toYmd(today) };
    case 'last_month': {
      const first = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const last = new Date(today.getFullYear(), today.getMonth(), 0); // day 0 = last day of prev month
      return { from: toYmd(first), to: toYmd(last) };
    }
    case 'custom':
      return { from: value.from, to: value.to };
    case 'all':
    default:
      return { from: '', to: '' };
  }
}

/**
 * The grey date text shown on the trigger for a value: the resolved range as
 * "2 Dec to 8 Dec 2026". Empty for All time (the name already says it) and for an
 * incomplete custom range.
 */
export function rangeDatesText(value: DateRangeValue, now: Date = new Date()): string {
  if (value.preset === 'all') return '';
  const { from, to } = resolveRange(value, now);
  return formatRange(from, to);
}

/** Whether a custom range is complete and in order (end not before start). */
export function isCustomValid(from: string, to: string): boolean {
  return !!from && !!to && from <= to;
}
