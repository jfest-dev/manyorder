// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { saveLastOrder, loadLastOrder, clearLastOrder } from './lastOrder';

const SLUG = 'kiri';
const KEY = `mo_last_order_${SLUG}`;
const DAY = 24 * 60 * 60 * 1000;

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('lastOrder storage', () => {
  it('saves and loads the latest order within 7 days', () => {
    saveLastOrder(SLUG, 'tok1', [128]);
    const loaded = loadLastOrder(SLUG);
    expect(loaded?.token).toBe('tok1');
    expect(loaded?.orderNumbers).toEqual([128]);
  });

  it('keeps only the latest order per store', () => {
    saveLastOrder(SLUG, 'tok1', [128]);
    saveLastOrder(SLUG, 'tok2', [129, 130]);
    const loaded = loadLastOrder(SLUG);
    expect(loaded?.token).toBe('tok2');
    expect(loaded?.orderNumbers).toEqual([129, 130]);
  });

  it('returns null and deletes a record older than 7 days', () => {
    const savedAt = Date.now() - 8 * DAY;
    localStorage.setItem(KEY, JSON.stringify({ token: 'old', orderNumbers: [1], savedAt }));
    expect(loadLastOrder(SLUG)).toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull(); // deleted on load
  });

  it('still shows a record from 6 days ago', () => {
    const savedAt = Date.now() - 6 * DAY;
    localStorage.setItem(KEY, JSON.stringify({ token: 'recent', orderNumbers: [2], savedAt }));
    expect(loadLastOrder(SLUG)?.token).toBe('recent');
  });

  it('clears a saved order', () => {
    saveLastOrder(SLUG, 'tok1', [128]);
    clearLastOrder(SLUG);
    expect(loadLastOrder(SLUG)).toBeNull();
  });

  it('drops and deletes a malformed record', () => {
    localStorage.setItem(KEY, '{not json');
    expect(loadLastOrder(SLUG)).toBeNull();
    localStorage.setItem(KEY, JSON.stringify({ token: 42, savedAt: 'x' }));
    expect(loadLastOrder(SLUG)).toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('never throws when storage is unavailable', () => {
    const boom = () => { throw new Error('QuotaExceeded'); };
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(boom);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(boom);
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(boom);
    expect(() => saveLastOrder(SLUG, 'tok1', [1])).not.toThrow();
    expect(loadLastOrder(SLUG)).toBeNull();
    expect(() => clearLastOrder(SLUG)).not.toThrow();
  });
});
