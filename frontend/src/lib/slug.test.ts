import { describe, it, expect } from 'vitest';
import { finalizeSlug, STORE_SLUG_MAX_LENGTH } from './slug';

describe('finalizeSlug', () => {
  it('mirrors the backend slug maximum of 50', () => {
    expect(STORE_SLUG_MAX_LENGTH).toBe(50);
  });

  it('trims a trailing hyphen on submit', () => {
    expect(finalizeSlug('hello-world-cafe-1-')).toBe('hello-world-cafe-1');
  });

  it('trims leading hyphens too', () => {
    expect(finalizeSlug('-my-shop')).toBe('my-shop');
  });

  it('leaves a clean slug unchanged', () => {
    expect(finalizeSlug('my-custom-link')).toBe('my-custom-link');
  });

  it('caps the length at the server maximum', () => {
    const long = 'a'.repeat(120);
    expect(finalizeSlug(long).length).toBe(STORE_SLUG_MAX_LENGTH);
  });

  it('does not leave a trailing hyphen when the cap lands on one', () => {
    // 49 chars, then a hyphen at position 50: the slice would end on the hyphen,
    // which is re-trimmed so the result never ends in a hyphen.
    const input = 'a'.repeat(49) + '-' + 'b'.repeat(10);
    const out = finalizeSlug(input);
    expect(out.endsWith('-')).toBe(false);
    expect(out.length).toBeLessThanOrEqual(STORE_SLUG_MAX_LENGTH);
  });

  it('returns empty when nothing usable remains', () => {
    expect(finalizeSlug('---')).toBe('');
    expect(finalizeSlug('')).toBe('');
  });
});
