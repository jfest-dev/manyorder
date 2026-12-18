import { describe, it, expect } from 'vitest';
import { isPreOrderQuery, matchesShopSearch } from './StorefrontView';

type P = { name: string; description: string | null; categoryName: string | null; preOrder: boolean };
const preorderItem: P = { name: 'Lunar cake', description: 'Reserve now', categoryName: 'Festive', preOrder: true };
const normalItem: P = { name: 'Latte', description: 'Hot coffee', categoryName: 'Drinks', preOrder: false };
// A normal (not pre-order) product whose own text happens to contain the word.
const wordInText: P = { name: 'Preorder guide', description: null, categoryName: null, preOrder: false };

describe('isPreOrderQuery', () => {
  it('matches the full word in any spacing, and a prefix of four or more', () => {
    for (const q of ['pre-order', 'pre order', 'preorder', 'PreOrder', 'preo', 'pre-o', 'pre o', 'preord']) {
      expect(isPreOrderQuery(q)).toBe(true);
    }
  });
  it('does not match the bare "pre" (three letters) or a non-prefix', () => {
    expect(isPreOrderQuery('pre')).toBe(false);
    expect(isPreOrderQuery('pr')).toBe(false);
    expect(isPreOrderQuery('prex')).toBe(false);
    expect(isPreOrderQuery('preordering')).toBe(false); // longer than the word, not a prefix
  });
});

describe('matchesShopSearch pre-order synonym', () => {
  it('finds a pre-order product for "pre-order", "pre order", "preorder" and "pre-o"', () => {
    for (const q of ['pre-order', 'pre order', 'preorder', 'pre-o']) {
      expect(matchesShopSearch(preorderItem, q)).toBe(true);
    }
  });

  it('does not match a normal product by those words unless its own text contains them', () => {
    for (const q of ['pre-order', 'pre order', 'preorder', 'pre-o']) {
      expect(matchesShopSearch(normalItem, q)).toBe(false);
    }
    // A normal product whose name contains the word is matched by the normal text search.
    expect(matchesShopSearch(wordInText, 'preorder')).toBe(true);
  });

  it('the bare "pre" does not pull in pre-order products on its own', () => {
    expect(matchesShopSearch(preorderItem, 'pre')).toBe(false); // no "pre" in its text either
  });

  it('normal searches still work on name, description and category', () => {
    expect(matchesShopSearch(normalItem, 'lat')).toBe(true);     // name
    expect(matchesShopSearch(normalItem, 'coffee')).toBe(true);  // description
    expect(matchesShopSearch(normalItem, 'drinks')).toBe(true);  // category
    expect(matchesShopSearch(normalItem, 'tea')).toBe(false);
    expect(matchesShopSearch(preorderItem, 'festive')).toBe(true);
    // Empty query matches everything.
    expect(matchesShopSearch(normalItem, '  ')).toBe(true);
  });
});
