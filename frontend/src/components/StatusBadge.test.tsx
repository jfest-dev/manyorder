// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MerchantStatusBadge, OrderStatusBadge, PaymentStatusBadge } from './StatusBadge';

beforeEach(() => cleanup());

const pill = (label: string) => screen.getByText(label) as HTMLElement;

// Guideline §2 order-status colours — each status keeps its own hue.
describe('OrderStatusBadge', () => {
  const CASES: [Parameters<typeof OrderStatusBadge>[0]['status'], string, string, string][] = [
    ['PENDING', 'Pending', 'rgb(255, 247, 237)', 'rgb(194, 65, 12)'],           // #FFF7ED / #C2410C
    ['CONFIRMED', 'Confirmed', 'rgb(239, 246, 255)', 'rgb(29, 78, 216)'],        // #EFF6FF / #1D4ED8
    ['PREPARING', 'Preparing', 'rgb(238, 242, 255)', 'rgb(67, 56, 202)'],        // #EEF2FF / #4338CA
    ['READY', 'Ready', 'rgb(245, 243, 255)', 'rgb(109, 40, 217)'],               // #F5F3FF / #6D28D9
    ['OUT_FOR_DELIVERY', 'Out for delivery', 'rgb(236, 254, 255)', 'rgb(14, 116, 144)'], // #ECFEFF / #0E7490
    ['DELIVERED', 'Delivered', 'rgb(240, 253, 244)', 'rgb(21, 128, 61)'],        // #F0FDF4 / #15803D
    ['COMPLETED', 'Completed', 'rgb(236, 253, 245)', 'rgb(4, 120, 87)'],         // #ECFDF5 / #047857
    ['CANCELLED', 'Cancelled', 'rgb(254, 242, 242)', 'rgb(185, 28, 28)'],        // #FEF2F2 / #B91C1C
  ];
  it.each(CASES)('%s uses the guideline colours', (status, label, bg, fg) => {
    cleanup();
    render(<OrderStatusBadge status={status} />);
    const el = pill(label);
    expect(el.style.background).toBe(bg);
    expect(el.style.color).toBe(fg);
  });
});

describe('PaymentStatusBadge', () => {
  it('Unpaid is guideline orange, Paid is guideline green', () => {
    render(<PaymentStatusBadge status="UNPAID" />);
    expect(pill('Unpaid').style.background).toBe('rgb(255, 247, 237)'); // #FFF7ED
    expect(pill('Unpaid').style.color).toBe('rgb(194, 65, 12)');        // #C2410C
    cleanup();
    render(<PaymentStatusBadge status="PAID" />);
    expect(pill('Paid').style.background).toBe('rgb(236, 253, 245)');   // #ECFDF5
    expect(pill('Paid').style.color).toBe('rgb(4, 120, 87)');           // #047857
  });

  it('Refunded is the grey neutral tag from the neutral tokens, with a 1px line border', () => {
    render(<PaymentStatusBadge status="REFUNDED" />);
    const el = pill('Refunded');
    expect(el.style.background).toBe('var(--tag-neutral)');
    expect(el.style.color).toBe('var(--text-muted)');
    expect(el.style.border).toBe('1px solid var(--border-strong)');
  });
});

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
