// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, cleanup, within, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { mockMatchMedia } from '../test-utils/matchMedia';
import { Table, type TableColumn } from './Table';

interface Row { id: number; name: string; qty: number; }
const ROWS: Row[] = [
  { id: 1, name: 'Coffee', qty: 12 },
  { id: 2, name: 'Pastry', qty: 7 },
  { id: 3, name: 'Tea', qty: 3 },
];
const COLS: TableColumn<Row>[] = [
  { key: 'name', header: 'Category', cell: (r) => <strong>{r.name}</strong> },
  { key: 'qty', header: 'Products', cell: (r) => r.qty, align: 'right' },
];

beforeEach(() => { cleanup(); mockMatchMedia(false); }); // desktop by default

describe('Table', () => {
  it('renders a header row and one body row per item on desktop', () => {
    const { container } = render(<Table columns={COLS} rows={ROWS} getKey={(r) => r.id} />);
    const desktop = container.querySelector('.mo-table-desktop') as HTMLElement;
    expect(desktop).toBeTruthy();
    const headers = within(desktop).getAllByRole('columnheader').map((th) => th.textContent);
    expect(headers).toEqual(['Category', 'Products']);
    // One <tr> per row in the body.
    expect(desktop.querySelectorAll('tbody tr').length).toBe(3);
    expect(within(desktop).getByText('Coffee')).toBeTruthy();
    expect(within(desktop).getByText('Pastry')).toBeTruthy();
  });

  it('shows the empty state inside the card when there are no rows', () => {
    render(<Table columns={COLS} rows={[]} getKey={(r) => r.id} empty="No categories yet." />);
    expect(screen.getByText('No categories yet.')).toBeTruthy();
    // No data rows.
    expect(document.querySelector('.mo-table tbody tr')).toBeNull();
  });

  it('adds a grip handle column as the first column when reorderable', () => {
    const { container } = render(
      <Table columns={COLS} rows={ROWS} getKey={(r) => r.id} reorderable onReorder={() => {}} />,
    );
    const desktop = container.querySelector('.mo-table-desktop') as HTMLElement;
    // Header has the leading grip column.
    expect(desktop.querySelector('thead th.mo-table-grip-col')).toBeTruthy();
    // Every body row leads with a grip cell holding the drag handle.
    const firstRow = desktop.querySelector('tbody tr') as HTMLElement;
    const firstCell = firstRow.children[0] as HTMLElement;
    expect(firstCell.classList.contains('mo-table-grip')).toBe(true);
    expect(within(firstRow).getByRole('button', { name: 'Drag to reorder' })).toBeTruthy();
  });

  it('omits the header row when hideHeader is set (feed-style lists)', () => {
    const { container } = render(<Table columns={COLS} rows={ROWS} getKey={(r) => r.id} hideHeader />);
    const desktop = container.querySelector('.mo-table-desktop') as HTMLElement;
    expect(desktop.querySelector('thead')).toBeNull();
    expect(within(desktop).queryByRole('columnheader')).toBeNull();
    // Rows are unaffected.
    expect(desktop.querySelectorAll('tbody tr').length).toBe(3);
  });

  it('carries the shared 24px-above-the-card spacing on its block, reset for a first child', () => {
    const { container } = render(<Table columns={COLS} rows={ROWS} getKey={(r) => r.id} />);
    expect(container.querySelector('.mo-table-block')).toBeTruthy();
    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');
    expect(css).toMatch(/\.mo-table-block\s*{\s*margin-top:\s*24px;?\s*}/);
    expect(css).toMatch(/\.mo-table-block:first-child\s*{\s*margin-top:\s*0;?\s*}/);
  });

  it('has no grip column when not reorderable', () => {
    const { container } = render(<Table columns={COLS} rows={ROWS} getKey={(r) => r.id} />);
    const desktop = container.querySelector('.mo-table-desktop') as HTMLElement;
    expect(desktop.querySelector('.mo-table-grip-col')).toBeNull();
    expect(desktop.querySelector('.mo-table-grip')).toBeNull();
  });

  it('renders each row as a card in the phone layout using the supplied card body', async () => {
    mockMatchMedia(true); // phone
    const { container } = render(
      <Table
        columns={COLS}
        rows={ROWS}
        getKey={(r) => r.id}
        renderCard={(r) => <div className="phone-body">{r.name} · {r.qty}</div>}
      />,
    );
    // The phone layout appears once the media-query effect runs.
    await waitFor(() => expect(container.querySelector('.mo-table-phone')).toBeTruthy());
    const phone = container.querySelector('.mo-table-phone') as HTMLElement;
    const cards = phone.querySelectorAll('.mo-table-card-row');
    expect(cards.length).toBe(3);
    expect(cards[0].querySelector('.phone-body')?.textContent).toBe('Coffee · 12');
    // Only one layout is in the DOM (no duplicate desktop copy).
    expect(container.querySelector('.mo-table-desktop')).toBeNull();
  });

  it('expandable: adds a trailing chevron column, toggles on row click, and shows a detail row', () => {
    const onToggleRow = vi.fn();
    const { container, rerender } = render(
      <Table
        columns={COLS}
        rows={ROWS}
        getKey={(r) => r.id}
        expandable
        isRowExpanded={() => false}
        onToggleRow={onToggleRow}
        renderDetail={(r) => <div className="detail">detail for {r.name}</div>}
      />,
    );
    const desktop = container.querySelector('.mo-table-desktop') as HTMLElement;
    // Header gains a trailing (blank) chevron column.
    expect(desktop.querySelector('thead th.mo-table-chevron-col')).toBeTruthy();
    // Each body row carries a chevron cell; no detail rows while collapsed.
    expect(desktop.querySelector('tbody td.mo-table-chevron')).toBeTruthy();
    expect(desktop.querySelector('.mo-table-detail-row')).toBeNull();
    // Clicking a row toggles it.
    (desktop.querySelectorAll('tbody tr')[0] as HTMLElement).click();
    expect(onToggleRow).toHaveBeenCalledWith(ROWS[0]);

    // When a row is expanded, its detail renders in a full-width row beneath it.
    rerender(
      <Table
        columns={COLS}
        rows={ROWS}
        getKey={(r) => r.id}
        expandable
        isRowExpanded={(r) => r.id === 2}
        onToggleRow={onToggleRow}
        renderDetail={(r) => <div className="detail">detail for {r.name}</div>}
      />,
    );
    const detailRow = container.querySelector('.mo-table-detail-row') as HTMLElement;
    expect(detailRow).toBeTruthy();
    const detailCell = detailRow.querySelector('td') as HTMLTableCellElement;
    // Spans every column (2 data + 1 chevron).
    expect(detailCell.getAttribute('colspan')).toBe('3');
    expect(detailCell.querySelector('.detail')?.textContent).toBe('detail for Pastry');
  });

  it('embedded: drops the outer card chrome and the top spacing so it sits inside a Panel', () => {
    const { container } = render(<Table columns={COLS} rows={ROWS} getKey={(r) => r.id} embedded />);
    expect(container.querySelector('.mo-table-block-embedded')).toBeTruthy();
    expect(container.querySelector('.mo-table-block')).toBeNull();
    expect(container.querySelector('.mo-table-card.mo-table-card-embedded')).toBeTruthy();
    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');
    expect(css).toMatch(/\.mo-table-card-embedded\s*{[^}]*box-shadow:\s*none/);
    expect(css).toMatch(/\.mo-table-block-embedded\s*{\s*margin-top:\s*0;?\s*}/);
  });

  it('calls onRowClick with the row when a desktop row is clicked', () => {
    const onRowClick = vi.fn();
    const { container } = render(
      <Table columns={COLS} rows={ROWS} getKey={(r) => r.id} onRowClick={onRowClick} />,
    );
    const desktop = container.querySelector('.mo-table-desktop') as HTMLElement;
    (desktop.querySelectorAll('tbody tr')[1] as HTMLElement).click();
    expect(onRowClick).toHaveBeenCalledWith(ROWS[1]);
  });

  it('shows nothing for the first 300ms on a first load, then a 5 row skeleton', async () => {
    const { container } = render(<Table columns={COLS} rows={[]} getKey={(r) => r.id} loading />);
    // No grey flash and no rows before the delay.
    expect(container.querySelector('.mo-skeleton')).toBeNull();
    expect(container.querySelector('.mo-table tbody tr')).toBeNull();
    // After the delay, five skeleton rows inside the table card.
    await waitFor(() => expect(container.querySelectorAll('.mo-table tbody tr').length).toBe(5));
    expect(container.querySelector('.mo-skeleton')).toBeTruthy();
  });

  it('shows 5 card skeletons on phones while first loading', async () => {
    mockMatchMedia(true);
    const { container } = render(<Table columns={COLS} rows={[]} getKey={(r) => r.id} loading />);
    await waitFor(() => expect(container.querySelectorAll('.mo-table-card-row').length).toBe(5));
    expect(container.querySelectorAll('.mo-table-card-row .mo-skeleton').length).toBeGreaterThan(0);
  });

  it('keeps the rows and shows no skeleton while refreshing data already on screen', () => {
    const { container } = render(<Table columns={COLS} rows={ROWS} getKey={(r) => r.id} loading />);
    expect(container.querySelectorAll('.mo-table-desktop tbody tr').length).toBe(3);
    expect(container.querySelector('.mo-skeleton')).toBeNull();
  });

  it('shows the error state inside the card and never the skeleton', async () => {
    const { rerender, container } = render(<Table columns={COLS} rows={[]} getKey={(r) => r.id} loading />);
    await waitFor(() => expect(container.querySelector('.mo-skeleton')).toBeTruthy());
    rerender(<Table columns={COLS} rows={[]} getKey={(r) => r.id} loading error="Could not load." />);
    expect(screen.getByText('Could not load.')).toBeTruthy();
    expect(container.querySelector('.mo-skeleton')).toBeNull();
    expect(container.querySelector('.mo-table')).toBeNull();
  });

  it('places the reorder note above the card (never inside it)', () => {
    const { container } = render(
      <Table columns={COLS} rows={ROWS} getKey={(r) => r.id} reorderable onReorder={() => {}} reorderNote="Drag the grip to reorder." />,
    );
    const note = container.querySelector('.mo-table-note') as HTMLElement;
    expect(note).toBeTruthy();
    expect(note.textContent).toBe('Drag the grip to reorder.');
    // The note is a sibling before the card, not within it.
    expect(note.nextElementSibling?.classList.contains('mo-table-card')).toBe(true);
    expect(container.querySelector('.mo-table-card .mo-table-note')).toBeNull();
  });

  it('keeps the no-line-after-last-row and header-fill rules in the stylesheet', () => {
    // These are enforced in CSS (jsdom does not apply it); assert the stylesheet
    // still carries the guards so a future edit cannot silently drop them.
    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');
    expect(css).toMatch(/\.mo-table tbody tr:last-child td\s*{\s*border-bottom:\s*none;?\s*}/);
    expect(css).toContain('.mo-table tbody tr:not(.mo-table-detail-row):hover td { background: #f5f5f5; }');
    const head = css.slice(css.indexOf('.mo-table thead th'), css.indexOf('.mo-table thead th') + 420);
    // The header is white (like the body rows), not a grey fill that blends into
    // the page background, at 14/600 (a little bigger than the 13px body rows).
    expect(head).toContain('background: var(--bg-card)');
    expect(head).not.toContain('background: #f5f5f5');
    expect(head).toContain('font-size: 14px');
    expect(head).toContain('font-weight: 600');
    // Roomy rows: header and body cells both pad 14px 16px.
    expect(head).toContain('padding: 14px 16px');
    const body = css.slice(css.indexOf('.mo-table tbody td {'), css.indexOf('.mo-table tbody td {') + 220);
    expect(body).toContain('padding: 14px 16px');
    expect(body).toContain('font-size: 13px');
  });
});
