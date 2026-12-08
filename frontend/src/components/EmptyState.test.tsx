// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { EmptyState } from './EmptyState';

beforeEach(() => cleanup());

// The four exact texts the app uses; they must not change.
const TEXTS = [
  'No products yet.',
  'No products yet. Add your first one.',
  'No products match your filters.',
  'No products match.',
];

describe('EmptyState', () => {
  it('stacks the icon above the text on one shared centre axis, 8px apart', () => {
    const { container } = render(<EmptyState text="No products yet." />);
    const box = screen.getByText('No products yet.').parentElement as HTMLElement;
    expect(box.style.display).toBe('flex');
    expect(box.style.flexDirection).toBe('column'); // icon over text
    expect(box.style.alignItems).toBe('center');    // same vertical centre axis
    expect(box.style.gap).toBe('8px');
    expect(box.style.textAlign).toBe('center');
    // Icon (an svg) comes first, text second.
    const svg = container.querySelector('svg') as SVGElement;
    const textDiv = screen.getByText('No products yet.');
    expect(svg).toBeTruthy();
    expect(svg.compareDocumentPosition(textDiv) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('uses grey #666666 13px text', () => {
    render(<EmptyState text="No products yet." />);
    const box = screen.getByText('No products yet.').parentElement as HTMLElement;
    // var(--text-muted) resolves to #666666.
    expect(box.style.color).toBe('var(--text-muted)');
    expect(box.style.fontSize).toBe('13px');
  });

  it('renders each of the exact texts unchanged', () => {
    for (const t of TEXTS) {
      cleanup();
      render(<EmptyState text={t} />);
      expect(screen.getByText(t)).toBeTruthy();
    }
  });

  it('compact: one line with 16px padding and no icon, for empty panels', () => {
    const { container } = render(<EmptyState text="No orders yet." compact />);
    const box = screen.getByText('No orders yet.') as HTMLElement;
    // A single line (the text is the box itself), not the icon-over-text stack.
    expect(box.style.padding).toBe('16px');
    expect(box.style.fontSize).toBe('13px');
    expect(box.style.color).toBe('var(--text-muted)');
    // No icon in the compact variant, so no tall gap above or below the line.
    expect(container.querySelector('svg')).toBeNull();
  });
});
