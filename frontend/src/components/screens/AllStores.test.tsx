// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, cleanup, screen } from '@testing-library/react';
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

describe('AllStores Create Store button (owner only)', () => {
  it('shows the Create Store button for an owner under the limit', () => {
    render(
      <AllStores stores={STORES} activeStoreId="a" onStoreChange={vi.fn()} onNavigate={vi.fn()} storeLimit={5} isOwner />,
    );
    const btn = screen.getByRole('button', { name: /create store/i });
    expect(btn).toBeTruthy();
    expect((btn as HTMLButtonElement).disabled).toBe(false);
  });

  it('hides the Create Store button for a staff account', () => {
    render(
      <AllStores stores={STORES} activeStoreId="a" onStoreChange={vi.fn()} onNavigate={vi.fn()} storeLimit={5} isOwner={false} />,
    );
    expect(screen.queryByRole('button', { name: /create store|store limit reached/i })).toBeNull();
  });

  it('shows the owner button disabled with the limit label at the limit', () => {
    render(
      <AllStores stores={STORES} activeStoreId="a" onStoreChange={vi.fn()} onNavigate={vi.fn()} storeLimit={2} isOwner />,
    );
    const btn = screen.getByRole('button', { name: /store limit reached/i });
    expect((btn as HTMLButtonElement).disabled).toBe(true);
  });
});
