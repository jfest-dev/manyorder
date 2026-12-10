// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { waLink } from './whatsapp';

/** The number that follows wa.me/ in the link waLink builds. */
const phoneOf = (link: string | null) => link && link.match(/wa\.me\/(\d+)\?/)?.[1];

describe('waLink phone-number handling', () => {
  it('returns null when there is no phone', () => {
    expect(waLink(null, 'hi')).toBeNull();
    expect(waLink('', 'hi')).toBeNull();
    expect(waLink('   ', 'hi')).toBeNull();
  });

  it('keeps Singapore (+65) numbers right with or without the plus and spaces', () => {
    expect(phoneOf(waLink('+65 9123 4567', 'hi'))).toBe('6591234567');
    expect(phoneOf(waLink('65 9123 4567', 'hi'))).toBe('6591234567');
    expect(phoneOf(waLink('+6591234567', 'hi'))).toBe('6591234567');
  });

  it('keeps Indonesia (+62) numbers right with or without the plus and spaces', () => {
    expect(phoneOf(waLink('+62 812 3456 7890', 'hi'))).toBe('6281234567890');
    expect(phoneOf(waLink('62 812 3456 7890', 'hi'))).toBe('6281234567890');
    expect(phoneOf(waLink('+6281234567890', 'hi'))).toBe('6281234567890');
  });

  // FINDING: waLink strips non-digits only; it does not convert a local leading 0 to the 62
  // country code. A number stored in local Indonesian form ("0812...") therefore produces a
  // wa.me number that still starts with 0, which WhatsApp cannot route. Owner phones must be
  // stored in international form for the link to work. This test documents that behaviour so a
  // future normalization change is a deliberate one.
  it('does NOT convert a local Indonesian leading 0 to 62 (documented limitation)', () => {
    expect(phoneOf(waLink('0812 3456 7890', 'hi'))).toBe('081234567890');
  });

  it('URL-encodes the text, so newlines and numbered lists survive in the link', () => {
    const text = 'Hi there:\n1. First\n2. Second';
    const link = waLink('+6591234567', text) as string;
    expect(link).toContain('%0A1.%20First%0A2.%20Second');
    // Decoding the query gives back the exact text, newlines included.
    const decoded = decodeURIComponent(link.split('?text=')[1]);
    expect(decoded).toBe(text);
  });
});
