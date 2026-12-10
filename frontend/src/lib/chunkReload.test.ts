// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { isChunkLoadError, reloadOnceForChunkError } from './chunkReload';

beforeEach(() => {
  try { sessionStorage.clear(); } catch { /* ignore */ }
});

describe('isChunkLoadError', () => {
  it('recognises the three dynamic-import failure messages, case-insensitively', () => {
    expect(isChunkLoadError(new Error('Failed to fetch dynamically imported module /assets/x.js'))).toBe(true);
    expect(isChunkLoadError(new Error('Importing a module script failed.'))).toBe(true);
    expect(isChunkLoadError(new Error('error loading dynamically imported module'))).toBe(true);
    expect(isChunkLoadError('FAILED TO FETCH DYNAMICALLY IMPORTED MODULE')).toBe(true);
  });

  it('is false for ordinary errors and non-errors', () => {
    expect(isChunkLoadError(new Error('Cannot read properties of undefined'))).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
    expect(isChunkLoadError(undefined)).toBe(false);
    expect(isChunkLoadError({})).toBe(false);
  });
});

describe('reloadOnceForChunkError', () => {
  it('reloads the first time and declines again within the window', () => {
    const reload = vi.fn();
    expect(reloadOnceForChunkError(reload)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
    // A second call right away is declined, so the page cannot loop.
    expect(reloadOnceForChunkError(reload)).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not throw when sessionStorage is unavailable', () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    const reload = vi.fn();
    expect(() => reloadOnceForChunkError(reload)).not.toThrow();
    expect(reload).toHaveBeenCalledTimes(1); // with no readable timestamp, it still reloads once
    getItem.mockRestore();
    setItem.mockRestore();
  });
});
