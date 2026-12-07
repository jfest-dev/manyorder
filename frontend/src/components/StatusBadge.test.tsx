// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MerchantStatusBadge } from './StatusBadge';

beforeEach(() => cleanup());

const pill = (label: string) => screen.getByText(label) as HTMLElement;

// Guideline §2 shop-status colours.
describe('MerchantStatusBadge', () => {
  it('shows Active in the guideline success colours', () => {
    render(<MerchantStatusBadge status="ACTIVE" />);
    const el = pill('Active');
    expect(el.style.background).toBe('rgb(236, 253, 245)'); // #ECFDF5
    expect(el.style.color).toBe('rgb(6, 95, 70)');          // #065F46
    expect(el.style.border).toBe('');                       // coloured tag: no border
  });

  it('shows Suspended in the guideline danger colours (red)', () => {
    render(<MerchantStatusBadge status="SUSPENDED" />);
    const el = pill('Suspended');
    expect(el.style.background).toBe('rgb(254, 226, 226)'); // #FEE2E2
    expect(el.style.color).toBe('rgb(185, 28, 28)');        // #B91C1C
    expect(el.style.border).toBe('');
  });

  it('shows Archived as the grey neutral tag, from the neutral tokens, with a 1px line border', () => {
    render(<MerchantStatusBadge status="ARCHIVED" />);
    const el = pill('Archived');
    // Tokens, not fresh hex: --tag-neutral #F5F5F5, --text-muted #666666, --border-strong #DDDDDD.
    expect(el.style.background).toBe('var(--tag-neutral)');
    expect(el.style.color).toBe('var(--text-muted)');
    expect(el.style.border).toBe('1px solid var(--border-strong)');
  });

  it('keeps the colour fixed by status when the label is overridden', () => {
    render(<MerchantStatusBadge status="ARCHIVED" label="Deleted by owner" />);
    expect(screen.queryByText('Archived')).toBeNull();
    const el = pill('Deleted by owner');
    expect(el.style.background).toBe('var(--tag-neutral)'); // still the neutral tag
    expect(el.style.color).toBe('var(--text-muted)');
    expect(el.style.border).toBe('1px solid var(--border-strong)');
  });
});
