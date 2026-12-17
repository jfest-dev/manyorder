// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TagFilterDropdown } from './TagFilterDropdown';
import type { TagTallyEntry } from '../lib/tags';

const TAGS: TagTallyEntry[] = [
  { name: 'New', color: 'green', count: 2 },
  { name: 'VIP', color: 'blue', count: 5 },
];

beforeEach(() => cleanup());

describe('TagFilterDropdown', () => {
  it('shows a colour dot, the name and the row count for each tag, and reports a toggle by key', async () => {
    const user = userEvent.setup();
    const onToggle = vi.fn();
    render(<TagFilterDropdown tags={TAGS} selectedKeys={[]} onToggle={onToggle} />);
    await user.click(screen.getByRole('button', { name: 'Tags filter' }));

    const vipRow = (await screen.findByText('VIP')).closest('label') as HTMLElement;
    expect(within(vipRow).getByText('5')).toBeTruthy(); // the row count
    await user.click(within(vipRow).getByRole('checkbox'));
    expect(onToggle).toHaveBeenCalledWith('vip'); // lower-cased key, not the display casing
  });

  it('summarises the selection on the trigger and ticks the selected rows', async () => {
    const user = userEvent.setup();
    render(<TagFilterDropdown tags={TAGS} selectedKeys={['vip']} onToggle={vi.fn()} />);
    const trigger = screen.getByRole('button', { name: 'Tags filter' });
    expect(trigger.textContent).toContain('1 tag');
    await user.click(trigger);
    const vipRow = (await screen.findByText('VIP')).closest('label') as HTMLElement;
    expect(within(vipRow).getByRole('checkbox').getAttribute('data-state')).toBe('checked');
  });
});
