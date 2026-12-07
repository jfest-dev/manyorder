import { describe, it, expect } from 'vitest';
import {
  resolveRange, rangeDatesText, formatDay, formatRange, isCustomValid,
  STANDARD_PRESETS, RANGE_PRESET_LABEL, type DateRangeValue,
} from './dateRange';

// A fixed "today" so every preset resolves deterministically: 8 Dec 2026.
const NOW = new Date(2026, 11, 8);
const v = (preset: DateRangeValue['preset'], from = '', to = ''): DateRangeValue => ({ preset, from, to });

describe('STANDARD_PRESETS', () => {
  it('lists the seven guideline presets in order, without All time', () => {
    expect(STANDARD_PRESETS).toEqual(['today', 'yesterday', '7d', '30d', 'month', 'last_month', 'custom']);
  });
  it('labels each preset as the guideline names them', () => {
    expect(STANDARD_PRESETS.map((p) => RANGE_PRESET_LABEL[p])).toEqual([
      'Today', 'Yesterday', 'Last 7 days', 'Last 30 days', 'This month', 'Last month', 'Pick dates',
    ]);
    expect(RANGE_PRESET_LABEL.all).toBe('All time');
  });
});

describe('resolveRange', () => {
  it('resolves each preset to the right inclusive calendar range', () => {
    expect(resolveRange(v('today'), NOW)).toEqual({ from: '2026-12-08', to: '2026-12-08' });
    expect(resolveRange(v('yesterday'), NOW)).toEqual({ from: '2026-12-07', to: '2026-12-07' });
    // Last 7 days on 8 Dec is 2 Dec to 8 Dec (7 days including today), per the guideline.
    expect(resolveRange(v('7d'), NOW)).toEqual({ from: '2026-12-02', to: '2026-12-08' });
    expect(resolveRange(v('30d'), NOW)).toEqual({ from: '2026-11-09', to: '2026-12-08' });
    expect(resolveRange(v('month'), NOW)).toEqual({ from: '2026-12-01', to: '2026-12-08' });
    expect(resolveRange(v('last_month'), NOW)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(resolveRange(v('custom', '2026-03-01', '2026-03-15'), NOW)).toEqual({ from: '2026-03-01', to: '2026-03-15' });
    expect(resolveRange(v('all'), NOW)).toEqual({ from: '', to: '' });
  });

  it('last_month crosses a year boundary correctly (Jan -> Dec of the previous year)', () => {
    const jan = new Date(2027, 0, 10);
    expect(resolveRange(v('last_month'), jan)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  });
});

describe('formatDay / formatRange', () => {
  it('writes a day as "2 Dec 2026"', () => {
    expect(formatDay('2026-12-02')).toBe('2 Dec 2026');
  });
  it('writes a same-year range as "2 Dec to 8 Dec 2026" with the word to, never a dash', () => {
    const text = formatRange('2026-12-02', '2026-12-08');
    expect(text).toBe('2 Dec to 8 Dec 2026');
    expect(text).not.toContain('\u2014');
    expect(text).not.toContain('\u2013');
  });
  it('collapses a single-day range to one date', () => {
    expect(formatRange('2026-12-08', '2026-12-08')).toBe('8 Dec 2026');
  });
  it('writes a cross-year range with both full dates', () => {
    expect(formatRange('2025-12-28', '2026-01-03')).toBe('28 Dec 2025 to 3 Jan 2026');
  });
});

describe('rangeDatesText', () => {
  it('shows the resolved dates for a preset and nothing for All time', () => {
    expect(rangeDatesText(v('today'), NOW)).toBe('8 Dec 2026');
    expect(rangeDatesText(v('7d'), NOW)).toBe('2 Dec to 8 Dec 2026');
    expect(rangeDatesText(v('all'), NOW)).toBe('');
  });
});

describe('isCustomValid', () => {
  it('needs both dates, end not before start', () => {
    expect(isCustomValid('2026-01-01', '2026-01-02')).toBe(true);
    expect(isCustomValid('2026-01-02', '2026-01-02')).toBe(true);
    expect(isCustomValid('2026-01-03', '2026-01-02')).toBe(false);
    expect(isCustomValid('', '2026-01-02')).toBe(false);
    expect(isCustomValid('2026-01-02', '')).toBe(false);
  });
});
