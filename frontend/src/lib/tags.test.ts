// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { tagTally, matchesAnyTag, tagKey } from './tags';
import type { CustomerTag } from './api';

const t = (name: string, color = 'gray'): CustomerTag => ({ name, color });

describe('tagTally', () => {
  it('merges tags case-insensitively and counts rows, not tag instances', () => {
    const rows: CustomerTag[][] = [
      [t('VIP', 'blue'), t('Wholesale', 'green')],
      [t('vip', 'blue')],
      [t('Vip', 'red'), t('vip', 'blue')], // same row twice: still one row for VIP
    ];
    const out = tagTally(rows);
    const vip = out.find((e) => tagKey(e.name) === 'vip')!;
    expect(vip.count).toBe(3); // three rows carry it, not four instances
    // Most common casing is "vip" (seen three times: vip, vip, and the duplicate), colour blue.
    expect(vip.name).toBe('vip');
    expect(vip.color).toBe('blue');
    const wholesale = out.find((e) => tagKey(e.name) === 'wholesale')!;
    expect(wholesale.count).toBe(1);
  });

  it('sorts entries by name and ignores blank tags', () => {
    const out = tagTally([[t('Regular')], [t('  ')], [t('new')]]);
    expect(out.map((e) => e.name)).toEqual(['new', 'Regular']);
  });

  it('picks the most common casing and colour, ties going to the first seen', () => {
    const rows: CustomerTag[][] = [
      [t('Vip', 'red')],
      [t('VIP', 'blue')],
      [t('VIP', 'blue')],
    ];
    const vip = tagTally(rows)[0];
    expect(vip.name).toBe('VIP'); // two VIP vs one Vip
    expect(vip.color).toBe('blue'); // two blue vs one red
  });
});

describe('matchesAnyTag', () => {
  it('matches a row that has ANY of the ticked tags, case-insensitively', () => {
    const row = [t('VIP'), t('Wholesale')];
    expect(matchesAnyTag(row, ['vip'])).toBe(true);
    expect(matchesAnyTag(row, ['new', 'wholesale'])).toBe(true); // either one is enough
    expect(matchesAnyTag(row, ['new'])).toBe(false);
  });

  it('matches every row when nothing is ticked', () => {
    expect(matchesAnyTag([], [])).toBe(true);
    expect(matchesAnyTag([t('VIP')], [])).toBe(true);
  });
});
