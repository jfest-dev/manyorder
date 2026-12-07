// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MerchantStatusBadge } from './StatusBadge';

beforeEach(() => cleanup());

const pill = (label: string) => screen.getByText(label) as HTMLElement;

describe('MerchantStatusBadge', () => {
  it('shows Active in the success green', () => {
    render(<MerchantStatusBadge status="ACTIVE" />);
    const el = pill('Active');
    expect(el.style.background).toBe('rgb(209, 250, 229)'); // #D1FAE5
    expect(el.style.color).toBe('rgb(4, 120, 87)');         // #047857
  });

  it('shows Suspended in the warning amber (not red)', () => {
    render(<MerchantStatusBadge status="SUSPENDED" />);
    const el = pill('Suspended');
    expect(el.style.background).toBe('rgb(254, 243, 199)'); // #FEF3C7
    expect(el.style.color).toBe('rgb(180, 83, 9)');         // #B45309
  });

  it('shows Archived in the neutral grey by default', () => {
    render(<MerchantStatusBadge status="ARCHIVED" />);
    const el = pill('Archived');
    expect(el.style.background).toBe('rgb(243, 244, 246)'); // #F3F4F6
    expect(el.style.color).toBe('rgb(75, 85, 99)');         // #4B5563
  });

  it('keeps the colour fixed by status when the label is overridden', () => {
    render(<MerchantStatusBadge status="ARCHIVED" label="Deleted by owner" />);
    expect(screen.queryByText('Archived')).toBeNull();
    const el = pill('Deleted by owner');
    expect(el.style.background).toBe('rgb(243, 244, 246)'); // still neutral grey
    expect(el.style.color).toBe('rgb(75, 85, 99)');
  });
});
