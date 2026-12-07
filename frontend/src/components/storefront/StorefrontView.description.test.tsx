// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { StorefrontView } from './StorefrontView';
import type { StorefrontStore } from './storefrontTypes';

function storeWith(storeDescription: string): StorefrontStore {
  return {
    name: 'Kiri Brew', storeDescription, logoUrl: null, themeColor: '#7C3AED',
    currency: 'SGD', phoneNumber: '', address: '', operatingHours: '',
  };
}

beforeEach(() => cleanup());

describe('StorefrontView store description', () => {
  it('shows the full description, never clamped, with no More/Less control', () => {
    // A description near the 200-char upstream cap: every word must be present.
    const text = 'Freshly roasted beans, pour-over and espresso, pastries baked each morning. '
      + 'Open from eight. We cater events, weddings and offices across the island with same-day delivery available.';
    render(<StorefrontView store={storeWith(text)} products={[]} preview />);

    // The whole text is rendered (no clamp, no truncation).
    expect(screen.getByText(text)).toBeTruthy();
    // The removed toggle must not come back.
    expect(screen.queryByRole('button', { name: /^(more|less)$/i })).toBeNull();
  });

  it('wraps a long unbroken link inside the card (overflow-wrap) and keeps line breaks', () => {
    const link = 'https://example.com/this/is/a/really/long/unbroken/path/that/would/otherwise/widen/the/card';
    const text = `Visit us\n${link}`;
    render(<StorefrontView store={storeWith(text)} products={[]} preview />);

    const p = screen.getByText((_c, node) => node?.textContent === text && node?.tagName === 'P') as HTMLElement;
    // overflow-wrap:anywhere lets the long link break so it can't widen the card;
    // pre-line preserves the merchant's newline.
    expect(p.style.overflowWrap).toBe('anywhere');
    expect(p.style.whiteSpace).toBe('pre-line');
    // Plain text: the link is not rendered as a clickable anchor.
    expect(p.querySelector('a')).toBeNull();
  });
});
