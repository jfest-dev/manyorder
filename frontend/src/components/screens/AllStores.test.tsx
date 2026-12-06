// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { AllStores } from './AllStores';

const STORES = [
  { id: 'a', name: 'Alpha', slug: 'alpha', color: '#0F766E', logo: undefined },
  { id: 'b', name: 'Bravo', slug: 'bravo', color: '#7C3AED', logo: undefined },
];

beforeEach(() => cleanup());

/** The store cards: the only divs carrying the card radius token. */
function cards(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>('div')).filter(
    (d) => d.style.borderRadius === 'var(--radius-medium)',
  );
}

describe('AllStores chosen-card border', () => {
  it('marks the chosen card with a 1px black border plus a 1px black ring (2px total)', () => {
    const { container } = render(
      <AllStores stores={STORES} activeStoreId="a" onStoreChange={vi.fn()} onNavigate={vi.fn()} />,
    );
    const [chosen, other] = cards(container);

    // 1px border (the primary token) + a 1px ring drawn with box-shadow = 2px total.
    expect(chosen.style.border).toBe('1px solid var(--primary-solid)');
    expect(chosen.style.boxShadow).toBe('0 0 0 1px var(--primary-solid)');

    // The unchosen card is a plain 1px grey border, no ring.
    expect(other.style.border).toBe('1px solid var(--border-subtle)');
    expect(other.style.boxShadow).toBe('');
  });

  it('keeps the card size unchanged between states (both borders are 1px, ring is outside)', () => {
    const { container } = render(
      <AllStores stores={STORES} activeStoreId="a" onStoreChange={vi.fn()} onNavigate={vi.fn()} />,
    );
    for (const card of cards(container)) {
      expect(card.style.border.startsWith('1px solid')).toBe(true);
      expect(card.style.border).not.toContain('2px');
    }
  });

  it('leaves no card built with a thick (2px) or hard-coded black border', () => {
    const { container } = render(
      <AllStores stores={STORES} activeStoreId="a" onStoreChange={vi.fn()} onNavigate={vi.fn()} />,
    );
    for (const card of cards(container)) {
      expect(card.style.border).not.toContain('2px');
      expect(card.style.border.toLowerCase()).not.toContain('#000');
    }
  });

  it('draws the store avatar as a rounded square, not a circle', () => {
    const { container } = render(
      <AllStores stores={STORES} activeStoreId="a" onStoreChange={vi.fn()} onNavigate={vi.fn()} />,
    );
    // 48px avatar -> 21% radius = 10px; the old 50% circle is gone.
    const avatars = Array.from(container.querySelectorAll<HTMLElement>('div')).filter(
      (d) => d.style.width === '48px' && d.style.height === '48px',
    );
    expect(avatars.length).toBe(2);
    for (const a of avatars) {
      expect(a.style.borderRadius).toBe('10px');
      expect(a.style.borderRadius).not.toBe('50%');
    }
  });
});
