// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { Table, type TableColumn } from './Table';

beforeEach(() => cleanup());

interface Row { id: number; name: string }
const columns: TableColumn<Row>[] = [{ key: 'name', header: 'Name', cell: (r) => r.name }];

describe('Table empty state', () => {
  it('an embedded table (inside a panel) uses the compact one-line empty state', () => {
    render(<Table embedded columns={columns} rows={[]} getKey={(r) => r.id} empty="No orders yet." />);
    const box = screen.getByText('No orders yet.') as HTMLElement;
    // Compact: 16px padding, not the generous 48px/24px stack that opens a tall gap.
    expect(box.style.padding).toBe('16px');
  });

  it('a full-card table keeps the generous centred empty state', () => {
    const { container } = render(<Table columns={columns} rows={[]} getKey={(r) => r.id} empty="No orders yet." />);
    const text = screen.getByText('No orders yet.');
    const box = text.parentElement as HTMLElement;
    expect(box.style.padding).toBe('48px 24px');
    // Still no icon here: Table passes an empty icon so lists stay plain.
    expect(container.querySelector('svg')).toBeNull();
  });
});
