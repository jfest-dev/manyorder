// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockMatchMedia } from '../test-utils/matchMedia';
import { DateRangeControl } from './DateRangeControl';
import type { DateRangeValue } from '../lib/dateRange';

// DatePicker is a Radix popover + calendar; mock it to a plain date input keyed by
// its aria-label so the custom fields are drivable in jsdom.
vi.mock('./DatePicker', () => ({
  DatePicker: ({ value, onChange, ariaLabel }: { value: string; onChange: (v: string) => void; ariaLabel?: string }) =>
    <input aria-label={ariaLabel} value={value} onChange={(e) => onChange(e.target.value)} />,
}));

const NOW = new Date(2026, 11, 8); // 8 Dec 2026

beforeEach(() => { cleanup(); mockMatchMedia(false); }); // desktop by default

function setup(initial: DateRangeValue, options?: Parameters<typeof DateRangeControl>[0]['options']) {
  const onChange = vi.fn();
  const utils = render(<DateRangeControl value={initial} onChange={onChange} now={NOW} options={options} />);
  return { onChange, ...utils };
}

describe('DateRangeControl trigger', () => {
  it('shows the preset name and the resolved dates', () => {
    setup({ preset: '7d', from: '', to: '' });
    const trigger = screen.getByRole('button', { name: 'Date range' });
    expect(trigger.textContent).toContain('Last 7 days');
    expect(trigger.textContent).toContain('2 Dec to 8 Dec 2026');
  });
  it('shows just the name for All time (no dates)', () => {
    setup({ preset: 'all', from: '', to: '' }, ['today', '7d', 'custom', 'all']);
    const trigger = screen.getByRole('button', { name: 'Date range' });
    expect(trigger.textContent).toContain('All time');
    expect(trigger.textContent).not.toContain('to ');
  });
});

describe('DateRangeControl options', () => {
  it('lists the seven standard presets in the guideline order', async () => {
    const user = userEvent.setup();
    setup({ preset: '30d', from: '', to: '' });
    await user.click(screen.getByRole('button', { name: 'Date range' }));
    const menu = screen.getByRole('menu');
    const labels = within(menu).getAllByRole('menuitemradio').map((b) => b.textContent);
    expect(labels).toEqual(['Today', 'Yesterday', 'Last 7 days', 'Last 30 days', 'This month', 'Last month', 'Pick dates']);
  });

  it('adds All time at the end only when asked', async () => {
    const user = userEvent.setup();
    setup({ preset: '30d', from: '', to: '' }, ['today', 'yesterday', '7d', '30d', 'month', 'last_month', 'custom', 'all']);
    await user.click(screen.getByRole('button', { name: 'Date range' }));
    const labels = within(screen.getByRole('menu')).getAllByRole('menuitemradio').map((b) => b.textContent);
    expect(labels[labels.length - 1]).toBe('All time');
  });

  it('marks the selected preset checked', async () => {
    const user = userEvent.setup();
    setup({ preset: '30d', from: '', to: '' });
    await user.click(screen.getByRole('button', { name: 'Date range' }));
    const sel = within(screen.getByRole('menu')).getByRole('menuitemradio', { name: /Last 30 days/ });
    expect(sel.getAttribute('aria-checked')).toBe('true');
  });

  it('picks a preset, emits the value and closes', async () => {
    const user = userEvent.setup();
    const { onChange } = setup({ preset: '30d', from: '', to: '' });
    await user.click(screen.getByRole('button', { name: 'Date range' }));
    await user.click(screen.getByRole('menuitemradio', { name: /Last 7 days/ }));
    expect(onChange).toHaveBeenCalledWith({ preset: '7d', from: '', to: '' });
    expect(screen.queryByRole('menu')).toBeNull();
  });
});

describe('DateRangeControl custom range', () => {
  it('reveals Start and End fields and keeps the previous range until valid and applied', async () => {
    const user = userEvent.setup();
    const { onChange } = setup({ preset: '30d', from: '', to: '' });
    await user.click(screen.getByRole('button', { name: 'Date range' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Pick dates' }));
    // Choosing Pick dates must not commit anything on its own.
    expect(onChange).not.toHaveBeenCalled();
    const start = screen.getByLabelText('Custom range start date');
    const end = screen.getByLabelText('Custom range end date');
    expect(start).toBeTruthy();
    expect(end).toBeTruthy();

    const apply = screen.getByRole('button', { name: 'Apply' }) as HTMLButtonElement;
    expect(apply.disabled).toBe(true); // nothing entered yet

    // End before start is invalid: Apply stays disabled, nothing emitted.
    fireEvent.change(start, { target: { value: '2026-05-10' } });
    fireEvent.change(end, { target: { value: '2026-05-01' } });
    expect((screen.getByRole('button', { name: 'Apply' }) as HTMLButtonElement).disabled).toBe(true);
    expect(onChange).not.toHaveBeenCalled();

    // A valid range enables Apply and commits only on Apply.
    fireEvent.change(end, { target: { value: '2026-05-20' } });
    const applyOk = screen.getByRole('button', { name: 'Apply' }) as HTMLButtonElement;
    expect(applyOk.disabled).toBe(false);
    await user.click(applyOk);
    expect(onChange).toHaveBeenCalledWith({ preset: 'custom', from: '2026-05-10', to: '2026-05-20' });
  });
});

describe('DateRangeControl keyboard', () => {
  it('moves focus between options with the arrow keys and closes on Escape', async () => {
    const user = userEvent.setup();
    setup({ preset: '30d', from: '', to: '' });
    await user.click(screen.getByRole('button', { name: 'Date range' }));
    const options = within(screen.getByRole('menu')).getAllByRole('menuitemradio');
    options[0].focus();
    expect(document.activeElement).toBe(options[0]);
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowDown' });
    expect(document.activeElement).toBe(options[1]);
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowUp' });
    expect(document.activeElement).toBe(options[0]);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('Enter on a focused option picks it', async () => {
    const user = userEvent.setup();
    const { onChange } = setup({ preset: '30d', from: '', to: '' });
    await user.click(screen.getByRole('button', { name: 'Date range' }));
    const today = within(screen.getByRole('menu')).getByRole('menuitemradio', { name: 'Today' });
    today.focus();
    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenCalledWith({ preset: 'today', from: '', to: '' });
  });
});
