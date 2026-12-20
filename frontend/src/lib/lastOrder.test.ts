// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { saveOrder, loadOrders, hideOrderStrip, markOrderFinished } from './lastOrder';

const SLUG = 'kiri';
const KEY = `mo_orders_${SLUG}`;
const LEGACY = `mo_last_order_${SLUG}`;
const DAY = 24 * 60 * 60 * 1000;

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('lastOrder multi-order storage', () => {
  it('saves and loads orders newest first', () => {
    saveOrder(SLUG, 'tok1', [1], 1000);
    saveOrder(SLUG, 'tok2', [2], 2000);
    const list = loadOrders(SLUG, 3000);
    expect(list.map((o) => o.token)).toEqual(['tok2', 'tok1']);
  });

  it('keeps at most 5 orders, dropping the oldest', () => {
    for (let i = 1; i <= 7; i++) saveOrder(SLUG, `tok${i}`, [i], i * 1000);
    const list = loadOrders(SLUG, 8000);
    expect(list).toHaveLength(5);
    expect(list.map((o) => o.token)).toEqual(['tok7', 'tok6', 'tok5', 'tok4', 'tok3']);
  });

  it('replaces an existing token instead of duplicating it', () => {
    saveOrder(SLUG, 'tok1', [1], 1000);
    saveOrder(SLUG, 'tok1', [1, 2], 5000); // same token, more numbers, later
    const list = loadOrders(SLUG, 6000);
    expect(list).toHaveLength(1);
    expect(list[0].orderNumbers).toEqual([1, 2]);
    expect(list[0].savedAt).toBe(5000);
  });

  it('keeps an unfinished order at 10 days and at 59 days, drops it past 60 days', () => {
    const now = Date.now();
    expect(loadOrders(SLUG, now).length).toBe(0);
    saveOrder(SLUG, 'd10', [1], now - 10 * DAY);
    expect(loadOrders(SLUG, now).map((o) => o.token)).toContain('d10');
    localStorage.clear();
    saveOrder(SLUG, 'd59', [2], now - 59 * DAY);
    expect(loadOrders(SLUG, now).map((o) => o.token)).toContain('d59');
    localStorage.clear();
    // The 60 day safety limit is inclusive; just past it the record is dropped.
    saveOrder(SLUG, 'edge', [3], now - 60 * DAY);
    expect(loadOrders(SLUG, now).map((o) => o.token)).toContain('edge');
    localStorage.clear();
    saveOrder(SLUG, 'old', [4], now - 60 * DAY - 1);
    expect(loadOrders(SLUG, now)).toEqual([]);
  });

  it('migrates the old single-order key into the list, then removes it', () => {
    const now = Date.now();
    localStorage.setItem(LEGACY, JSON.stringify({ token: 'legacy', orderNumbers: [9], savedAt: now - 1 * DAY }));
    const list = loadOrders(SLUG, now);
    expect(list.map((o) => o.token)).toContain('legacy');
    expect(localStorage.getItem(LEGACY)).toBeNull(); // removed after migration
  });

  it('does not duplicate a legacy record that already exists by token', () => {
    const now = Date.now();
    saveOrder(SLUG, 'same', [1], now - 1 * DAY);
    localStorage.setItem(LEGACY, JSON.stringify({ token: 'same', orderNumbers: [1], savedAt: now - 2 * DAY }));
    const list = loadOrders(SLUG, now);
    expect(list.filter((o) => o.token === 'same')).toHaveLength(1);
  });

  it('hides the strip for one order but keeps it in the list', () => {
    saveOrder(SLUG, 'tok1', [1], 1000);
    saveOrder(SLUG, 'tok2', [2], 2000);
    hideOrderStrip(SLUG, 'tok2', 3000);
    const list = loadOrders(SLUG, 3000);
    expect(list).toHaveLength(2); // still remembered
    expect(list.find((o) => o.token === 'tok2')?.dismissed).toBe(true);
    expect(list.find((o) => o.token === 'tok1')?.dismissed).toBeUndefined();
  });

  it('saving the same token again clears its hidden flag so the strip returns', () => {
    saveOrder(SLUG, 'tok1', [1], 1000);
    hideOrderStrip(SLUG, 'tok1', 2000);
    saveOrder(SLUG, 'tok1', [1], 3000);
    const list = loadOrders(SLUG, 4000);
    expect(list[0].dismissed).toBeUndefined();
  });

  it('records finishedAt once and does not move it on a later call', () => {
    saveOrder(SLUG, 'tok1', [1], 1000);
    markOrderFinished(SLUG, 'tok1', 5000);
    expect(loadOrders(SLUG, 6000).find((o) => o.token === 'tok1')?.finishedAt).toBe(5000);
    markOrderFinished(SLUG, 'tok1', 9000); // later sighting must not move it
    expect(loadOrders(SLUG, 10000).find((o) => o.token === 'tok1')?.finishedAt).toBe(5000);
  });

  it('keeps a finished order for 24 hours after finishedAt, then drops it', () => {
    saveOrder(SLUG, 'tok1', [1], 1000);
    markOrderFinished(SLUG, 'tok1', 2000);
    expect(loadOrders(SLUG, 2000 + DAY).map((o) => o.token)).toEqual(['tok1']); // exactly 24h: kept
    expect(loadOrders(SLUG, 2000 + DAY + 1)).toEqual([]); // just past 24h: gone
  });

  it('keeps an unfinished order while a finished one drops after 24 hours', () => {
    const now = Date.now();
    saveOrder(SLUG, 'live', [1], now - 3 * DAY); // unfinished, well within the safety limit
    saveOrder(SLUG, 'done', [2], now - 3 * DAY);
    markOrderFinished(SLUG, 'done', now - 2 * DAY); // finished more than 24h ago
    const tokens = loadOrders(SLUG, now).map((o) => o.token);
    expect(tokens).toContain('live');
    expect(tokens).not.toContain('done');
  });

  it('keeps a record without finishedAt at 10 days (the unfinished rule)', () => {
    const now = Date.now();
    localStorage.setItem(KEY, JSON.stringify([{ token: 'old', orderNumbers: [1], savedAt: now - 10 * DAY }]));
    expect(loadOrders(SLUG, now).map((o) => o.token)).toEqual(['old']);
  });

  it('drops malformed records and returns an empty list on unreadable storage', () => {
    localStorage.setItem(KEY, '{not json');
    expect(loadOrders(SLUG)).toEqual([]);
    localStorage.setItem(KEY, JSON.stringify([{ token: 5, savedAt: 'x' }]));
    expect(loadOrders(SLUG)).toEqual([]);
  });

  it('never throws when storage is unavailable', () => {
    const boom = () => { throw new Error('QuotaExceeded'); };
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(boom);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(boom);
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(boom);
    expect(() => saveOrder(SLUG, 'tok1', [1])).not.toThrow();
    expect(loadOrders(SLUG)).toEqual([]);
    expect(() => hideOrderStrip(SLUG, 'tok1')).not.toThrow();
  });
});
