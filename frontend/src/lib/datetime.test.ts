import { describe, it, expect } from 'vitest';
import { formatPreorderReady, isPreorderDatePast } from './datetime';

// A fixed "now" so the past/today/future cases are deterministic: local 15 Jun 2026.
const NOW = new Date(2026, 5, 15, 12, 0, 0);

describe('isPreorderDatePast', () => {
  it('is false when no date is set', () => {
    expect(isPreorderDatePast(null, NOW)).toBe(false);
    expect(isPreorderDatePast(undefined, NOW)).toBe(false);
    expect(isPreorderDatePast('', NOW)).toBe(false);
  });

  it('is false for an unparseable date', () => {
    expect(isPreorderDatePast('not-a-date', NOW)).toBe(false);
  });

  it('is true only for a date strictly before today', () => {
    expect(isPreorderDatePast('2026-06-14', NOW)).toBe(true);
    expect(isPreorderDatePast('2026-06-15', NOW)).toBe(false); // today
    expect(isPreorderDatePast('2026-06-16', NOW)).toBe(false); // future
  });
});

describe('formatPreorderReady', () => {
  // The pastness uses the real "now"; use a clearly past and a clearly future date.
  const PAST = '2020-01-01';
  const FUTURE = '2099-12-31';

  it('shows a future date with its time window', () => {
    expect(formatPreorderReady(FUTURE, '11:00', '15:30')).toBe('31 Dec 2099 | 11am - 3:30pm');
  });

  it('shows a future date alone when the window is incomplete', () => {
    expect(formatPreorderReady(FUTURE, '11:00', null)).toBe('31 Dec 2099');
    expect(formatPreorderReady(FUTURE, null, null)).toBe('31 Dec 2099');
  });

  it('shows todays date (not treated as past)', () => {
    const today = new Date();
    const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    expect(formatPreorderReady(iso, null, null)).not.toBeNull();
  });

  it('returns null for a past date, with or without a time window', () => {
    expect(formatPreorderReady(PAST, '11:00', '15:30')).toBeNull();
    expect(formatPreorderReady(PAST, null, null)).toBeNull();
  });

  it('shows a time-only range when no date is set', () => {
    expect(formatPreorderReady(null, '11:00', '15:30')).toBe('11am - 3:30pm');
  });

  it('returns null when nothing is set', () => {
    expect(formatPreorderReady(null, null, null)).toBeNull();
  });
});
