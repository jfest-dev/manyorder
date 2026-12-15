// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { LayoutDashboard } from 'lucide-react';
import { NavItem } from './NavItem';

afterEach(() => cleanup());

describe('NavItem marks the current page', () => {
  it('sets aria-current="page" on the active item', () => {
    render(<NavItem icon={LayoutDashboard} label="Overview" active onClick={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Overview' }).getAttribute('aria-current')).toBe('page');
  });

  it('leaves aria-current off an idle item', () => {
    render(<NavItem icon={LayoutDashboard} label="Overview" onClick={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Overview' }).getAttribute('aria-current')).toBeNull();
  });

  it('marks the item active when one of its sub-items is the active sub-item', () => {
    render(
      <NavItem
        icon={LayoutDashboard}
        label="Orders"
        subItems={[{ label: 'All orders', id: 'all' }]}
        activeSubItem="all"
        onClick={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: /Orders/ }).getAttribute('aria-current')).toBe('page');
  });
});
