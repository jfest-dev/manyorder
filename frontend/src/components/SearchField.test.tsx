// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SearchField } from './SearchField';

beforeEach(() => cleanup());

describe('SearchField', () => {
  it('exposes the accessible name and placeholder, and is a search box', () => {
    render(<SearchField value="" onChange={() => {}} ariaLabel="Search orders" placeholder="Search by order #" />);
    const input = screen.getByRole('searchbox', { name: 'Search orders' }) as HTMLInputElement;
    expect(input.getAttribute('placeholder')).toBe('Search by order #');
    expect(input.type).toBe('search');
  });

  it('reports every keystroke through onChange', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<SearchField value="" onChange={onChange} ariaLabel="Search products" />);
    // Controlled and held at "", so each keystroke reports just that character.
    await user.type(screen.getByRole('searchbox', { name: 'Search products' }), 'abc');
    expect(onChange.mock.calls.map((c) => c[0])).toEqual(['a', 'b', 'c']);
  });

  it('follows the guideline field rules: 40px tall, 8px radius, a 1px line', () => {
    render(<SearchField value="" onChange={() => {}} ariaLabel="Search shops" />);
    const input = screen.getByRole('searchbox', { name: 'Search shops' }) as HTMLInputElement;
    expect(input.style.height).toBe('40px');
    expect(input.style.borderRadius).toBe('var(--radius-field)'); // 8px token
    expect(input.style.border).toBe('1px solid var(--border-strong)');
  });

  it('turns the line black on focus and back on blur', () => {
    render(<SearchField value="" onChange={() => {}} ariaLabel="Search shops" />);
    const input = screen.getByRole('searchbox', { name: 'Search shops' }) as HTMLInputElement;
    fireEvent.focus(input);
    expect(input.style.border).toBe('1px solid var(--primary-solid)'); // --primary-solid is #000000
    fireEvent.blur(input);
    expect(input.style.border).toBe('1px solid var(--border-strong)');
  });

  it('carries a decorative leading icon that is hidden from the accessible name', () => {
    const { container } = render(<SearchField value="" onChange={() => {}} ariaLabel="Search shops" />);
    const icon = container.querySelector('svg') as SVGElement;
    expect(icon).toBeTruthy();
    expect(icon.getAttribute('aria-hidden')).toBe('true');
    // Leaves room for the icon so text never sits under it.
    const input = screen.getByRole('searchbox', { name: 'Search shops' }) as HTMLInputElement;
    expect(input.style.paddingLeft).toBe('36px');
  });

  it('gets the shared .text-small class, the single source of its 13/14/16px sizing', () => {
    render(<SearchField value="" onChange={() => {}} ariaLabel="Search shops" />);
    const input = screen.getByRole('searchbox', { name: 'Search shops' }) as HTMLInputElement;
    expect(input.className).toContain('text-small');
  });
});
