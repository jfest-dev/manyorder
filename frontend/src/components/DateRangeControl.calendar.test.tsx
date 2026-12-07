// @vitest-environment jsdom
//
// These tests drive the REAL DatePicker (Radix Popover + react-day-picker), not a
// mock, so they exercise the bug that mocked tests missed: the calendar opens in a
// portal outside the control's wrapper, and tapping a day must pick the date without
// dismissing the panel. One run on the desktop panel, one on the phone bottom sheet.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockMatchMedia } from '../test-utils/matchMedia';
import { DateRangeControl } from './DateRangeControl';
import type { DateRangeValue } from '../lib/dateRange';

// The real calendar opens on the current month, so pick two mid-month days that
// exist in every month and resolve the expected 'YYYY-MM-DD' against today.
const NOW = new Date();
const YM = `${NOW.getFullYear()}-${String(NOW.getMonth() + 1).padStart(2, '0')}`;
const START_DAY = '15';
const END_DAY = '16';
const EXPECTED_FROM = `${YM}-15`;
const EXPECTED_TO = `${YM}-16`;

beforeEach(() => {
  cleanup();
  mockMatchMedia(false);
});

/** The open react-day-picker calendar (portaled to the body), once it has rendered. */
async function calendar(): Promise<HTMLElement> {
  return waitFor(() => {
    const el = document.querySelector('.mo-daypicker');
    if (!el) throw new Error('calendar not open');
    return el as HTMLElement;
  });
}

/** Open Pick dates, choose a start and end day in the calendar, and Apply. */
async function pickCustomRange(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('menuitemradio', { name: 'Pick dates' }));
  // Picking Pick dates reveals the fields but must not commit or close anything.
  expect(screen.getByRole('menu')).toBeTruthy();

  await user.click(screen.getByRole('button', { name: 'Custom range start date' }));
  await user.click(within(await calendar()).getByText(START_DAY));
  // The day was picked and the calendar closed, but the panel is still open.
  expect(screen.getByRole('menu')).toBeTruthy();

  await user.click(screen.getByRole('button', { name: 'Custom range end date' }));
  await user.click(within(await calendar()).getByText(END_DAY));
  expect(screen.getByRole('menu')).toBeTruthy();

  await user.click(screen.getByRole('button', { name: 'Apply' }));
}

describe('DateRangeControl calendar (desktop panel)', () => {
  it('sets a start and end date without the panel closing, then applies the range', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const value: DateRangeValue = { preset: '30d', from: '', to: '' };
    render(<DateRangeControl value={value} onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: 'Date range' }));
    await pickCustomRange(user);

    expect(onChange).toHaveBeenCalledWith({ preset: 'custom', from: EXPECTED_FROM, to: EXPECTED_TO });
    // The panel closes only on Apply.
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('keeps Apply disabled until both dates are set and end is not before start', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<DateRangeControl value={{ preset: '30d', from: '', to: '' }} onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: 'Date range' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Pick dates' }));

    const apply = () => screen.getByRole('button', { name: 'Apply' }) as HTMLButtonElement;
    expect(apply().disabled).toBe(true); // nothing chosen yet

    await user.click(screen.getByRole('button', { name: 'Custom range start date' }));
    await user.click(within(await calendar()).getByText(START_DAY));
    expect(apply().disabled).toBe(true); // only the start is set

    await user.click(screen.getByRole('button', { name: 'Custom range end date' }));
    await user.click(within(await calendar()).getByText(END_DAY));
    expect(apply().disabled).toBe(false); // both set, end after start
    expect(onChange).not.toHaveBeenCalled(); // still nothing committed before Apply
  });
});

describe('DateRangeControl calendar (phone bottom sheet)', () => {
  beforeEach(() => mockMatchMedia(true));

  it('sets the range from the bottom sheet, with the calendar above the sheet', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<DateRangeControl value={{ preset: '30d', from: '', to: '' }} onChange={onChange} options={['today', '7d', '30d', 'custom', 'all']} />);

    await user.click(screen.getByRole('button', { name: 'Date range' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Pick dates' }));

    await user.click(screen.getByRole('button', { name: 'Custom range start date' }));
    const cal = await calendar();
    // The calendar layer (1300) sits above the phone sheet (1200).
    const content = cal.closest('.mo-popover-content') as HTMLElement;
    expect(content.style.zIndex).toBe('1300');

    await user.click(within(cal).getByText(START_DAY));
    expect(screen.getByRole('menu')).toBeTruthy(); // picking a day did not close the sheet

    await user.click(screen.getByRole('button', { name: 'Custom range end date' }));
    await user.click(within(await calendar()).getByText(END_DAY));
    await user.click(screen.getByRole('button', { name: 'Apply' }));

    expect(onChange).toHaveBeenCalledWith({ preset: 'custom', from: EXPECTED_FROM, to: EXPECTED_TO });
  });
});
