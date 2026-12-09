// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { ADMIN_STRINGS, BANNED_JARGON } from './adminStrings';

/** Collect every string value in the strings object. */
function allStrings(obj: unknown, out: string[] = []): string[] {
  if (typeof obj === 'string') out.push(obj);
  else if (Array.isArray(obj)) obj.forEach((v) => allStrings(v, out));
  else if (obj && typeof obj === 'object') Object.values(obj).forEach((v) => allStrings(v, out));
  return out;
}

describe('admin dashboard strings are in plain words', () => {
  const strings = allStrings(ADMIN_STRINGS);

  it('has no banned jargon anywhere in the labels', () => {
    for (const s of strings) {
      for (const word of BANNED_JARGON) {
        expect(s.toLowerCase().includes(word), `"${s}" contains banned word "${word}"`).toBe(false);
      }
    }
  });

  it('contains the section titles, with the removed ones gone', () => {
    expect(strings).toContain('What happened');
    expect(strings).toContain('Owners who need help');
    expect(strings).toContain('Recent actions');
    // The two old panels were replaced by Owners who need help.
    expect(strings).not.toContain('Needs your action');
    expect(strings).not.toContain('Where sign-ups stop');
    // The old wordy labels and the removed More details expander are gone.
    expect(strings).not.toContain('Where people drop off');
    expect(strings).not.toContain('Right now (ignores the dates)');
    expect(strings).not.toContain('More details');
  });

  it('uses the plain top-tile labels the admin asked for', () => {
    const tiles = Object.values(ADMIN_STRINGS.rightNow);
    // The two fixed-window tiles (Signed in this week/month) were removed: they ignored the
    // date filter and duplicated the "Signed in" tile in What happened.
    expect(tiles).toEqual(['Active shops', 'Suspended', 'Protected']);
  });
});
