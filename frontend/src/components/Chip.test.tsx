// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { Chip } from './Chip';

afterEach(() => cleanup());

describe('Chip', () => {
  it('shows its label and an optional count, and reflects selection with aria-pressed', () => {
    const { rerender } = render(<Chip label="Active" count={5} selected={false} />);
    const chip = screen.getByRole('button', { name: 'Active (5)' });
    expect(chip.getAttribute('aria-pressed')).toBe('false');
    rerender(<Chip label="Active" count={5} selected />);
    expect(screen.getByRole('button', { name: 'Active (5)' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('omits the count when none is given', () => {
    render(<Chip label="All" selected />);
    expect(screen.getByRole('button', { name: 'All' })).toBeTruthy();
  });

  it('fills with black when selected and soft grey when not; the border never changes', () => {
    const { rerender } = render(<Chip label="X" selected={false} />);
    const neutral = screen.getByRole('button');
    expect(neutral.style.background).toContain('--bg-card-subtle');
    expect(neutral.style.border).toContain('--border-subtle');
    rerender(<Chip label="X" selected />);
    const on = screen.getByRole('button');
    expect(on.style.background).toContain('--primary-solid');
    expect(on.style.border).toContain('--border-subtle'); // unchanged
  });

  it('uses a provided selected colour (the storefront shop accent)', () => {
    render(<Chip label="X" selected selectedColor="var(--sf-accent)" />);
    expect(screen.getByRole('button').style.background).toContain('--sf-accent');
  });

  it('calls onClick when pressed', async () => {
    const onClick = vi.fn();
    render(<Chip label="X" onClick={onClick} />);
    await userEvent.setup().click(screen.getByRole('button'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
