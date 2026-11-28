// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react';
import { ReorderableList } from './ReorderableList';

type Item = { id: string };

function renderList(items: Item[], onReorder: (next: Item[]) => void) {
  return render(
    <ReorderableList
      items={items}
      getKey={(i) => i.id}
      onReorder={onReorder}
      renderRow={(item, { handle, setNodeRef }) => (
        <div data-testid={`row-${item.id}`} ref={setNodeRef as (el: HTMLElement | null) => void}>
          {handle}
          <span>{item.id}</span>
        </div>
      )}
    />,
  );
}

function renderedOrder(): string[] {
  return screen.getAllByText(/^[A-Z]$/).map((n) => n.textContent as string);
}

// Drag the first row to the end. With jsdom's zero-size rects the hit-test always
// targets the last row, so the first item moves to the end (A,B,C -> B,C,A). A flush
// between move and release mirrors how real pointer events render in between.
async function dragFirstToEnd() {
  const grips = screen.getAllByLabelText('Drag to reorder');
  await act(async () => { fireEvent.pointerDown(grips[0], { button: 0 }); });
  await act(async () => { window.dispatchEvent(new MouseEvent('pointermove', { clientY: 1000 })); });
  await act(async () => { await Promise.resolve(); });
  await act(async () => { window.dispatchEvent(new MouseEvent('pointerup', {})); });
  await act(async () => { await Promise.resolve(); });
}

beforeEach(() => cleanup());

describe('ReorderableList', () => {
  it('keeps the dropped order even when the parent does not feed the new order back as items', async () => {
    // Regression test for "reorder only works after a refresh": an async consumer
    // persists in the background and does NOT synchronously update `items`. The
    // list must show the committed order, not snap back to the stale prop.
    const onReorder = vi.fn();
    renderList([{ id: 'A' }, { id: 'B' }, { id: 'C' }], onReorder);

    await dragFirstToEnd();

    // The drag committed the new order to the consumer...
    expect(onReorder).toHaveBeenCalled();
    expect((onReorder.mock.calls.at(-1)![0] as Item[]).map((i) => i.id)).toEqual(['B', 'C', 'A']);
    // ...and the visible order reflects it (no revert to the old prop).
    expect(renderedOrder()).toEqual(['B', 'C', 'A']);
  });

  it('still syncs when the source list actually changes (add/remove/edit/refetch)', () => {
    const onReorder = vi.fn();
    const { rerender } = renderList([{ id: 'A' }, { id: 'B' }], onReorder);
    expect(renderedOrder()).toEqual(['A', 'B']);
    rerender(
      <ReorderableList
        items={[{ id: 'A' }, { id: 'B' }, { id: 'C' }]}
        getKey={(i) => i.id}
        onReorder={onReorder}
        renderRow={(item, { handle, setNodeRef }) => (
          <div data-testid={`row-${item.id}`} ref={setNodeRef as (el: HTMLElement | null) => void}>
            {handle}
            <span>{item.id}</span>
          </div>
        )}
      />,
    );
    expect(renderedOrder()).toEqual(['A', 'B', 'C']);
  });
});
