// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Button } from './Button';

beforeEach(() => cleanup());

describe('Button', () => {
  it('calls onClick when enabled', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Save</Button>);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('a disabled button cannot be clicked', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<Button onClick={onClick} disabled>Save</Button>);
    const btn = screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    await user.click(btn);
    expect(onClick).not.toHaveBeenCalled();
    // Exact greys, no opacity.
    expect(btn.style.cursor).toBe('not-allowed');
    expect(btn.style.opacity).toBe('');
    expect(btn.style.background).toContain('--border-strong'); // primary disabled fill
    expect(btn.style.color).toContain('--text-secondary');
  });

  it('centres its content (icon + label) with a gap', () => {
    render(<Button><span>icon</span>Label</Button>);
    const btn = screen.getByRole('button', { name: 'icon Label' });
    expect(btn.style.display).toBe('inline-flex');
    expect(btn.style.alignItems).toBe('center');
    expect(btn.style.justifyContent).toBe('center');
    expect(btn.style.gap).toBe('8px');
    expect(btn.style.whiteSpace).toBe('nowrap'); // never wraps/cut
  });

  it('applies the medium and small heights', () => {
    const { rerender } = render(<Button>Go</Button>);
    expect((screen.getByRole('button') as HTMLButtonElement).style.height).toBe('36px');
    rerender(<Button size="small">Go</Button>);
    expect((screen.getByRole('button') as HTMLButtonElement).style.height).toBe('32px');
  });

  it('treats the legacy "ghost" variant as plain (transparent, no border)', () => {
    render(<Button variant="ghost">X</Button>);
    const btn = screen.getByRole('button', { name: 'X' }) as HTMLButtonElement;
    expect(btn.style.background).toBe('transparent');
  });

  it('destructive uses the danger fill; secondary carries a line border', () => {
    const { rerender } = render(<Button variant="destructive">Del</Button>);
    expect((screen.getByRole('button') as HTMLButtonElement).style.background).toContain('--error-color');
    rerender(<Button variant="secondary">Sec</Button>);
    expect((screen.getByRole('button') as HTMLButtonElement).style.border).toContain('--border-strong');
  });
});
