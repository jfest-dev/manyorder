// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DropOff } from './AdminDashboard';
import type { AdminDashboardDropStep } from '../../lib/api';

beforeEach(() => cleanup());

const step = (s: string, count: number, stuck: { kind: string; id: number; name: string }[] = []): AdminDashboardDropStep =>
  ({ step: s, count, stuck });

describe('DropOff (Where sign-ups stop)', () => {
  it('shows a plain empty state and no bars when there are no sign-ups', () => {
    const { container } = render(<DropOff steps={[step('signed_up', 0), step('verified', 0)]} />);
    // The panel always measures the last 30 days and says so, with the matching empty text.
    expect(screen.getByText('Last 30 days')).toBeTruthy();
    expect(screen.getByText('No sign-ups in the last 30 days.')).toBeTruthy();
    // No step rows and no bars at all.
    expect(screen.queryByText('Signed up')).toBeNull();
    expect(container.querySelectorAll('button').length).toBe(0);
    // A bar fill is a span sized by a percent width; there must be none.
    const fills = [...container.querySelectorAll('span')].filter((el) => /%$/.test((el as HTMLElement).style.width));
    expect(fills.length).toBe(0);
  });

  it('labels the panel as the last 30 days even when there are sign-ups', () => {
    render(<DropOff steps={[step('signed_up', 10), step('verified', 6)]} />);
    expect(screen.getByText('Last 30 days')).toBeTruthy();
  });

  it('sizes each bar to the share of sign-ups that reached the step', () => {
    const steps = [step('signed_up', 10), step('verified', 6), step('created_store', 3)];
    const { container } = render(<DropOff steps={steps} />);
    const fills = [...container.querySelectorAll('span')]
      .map((el) => (el as HTMLElement).style.width)
      .filter((w) => w.endsWith('%'));
    // 10/10, 6/10, 3/10 of all sign-ups.
    expect(fills).toEqual(['100%', '60%', '30%']);
    expect(screen.getByText('Signed up')).toBeTruthy();
    expect(screen.getByText('Confirmed email')).toBeTruthy();
  });

  it('expands only a step where people stopped, and never shows an empty-detail line', async () => {
    const user = userEvent.setup();
    const steps = [
      step('signed_up', 10),                                   // nobody stuck here
      step('verified', 6, [{ kind: 'user', id: 1, name: 'Ann' }]), // two stopped here
    ];
    render(<DropOff steps={steps} />);

    // The step with nobody stopping is not a button and has no chevron.
    expect(screen.queryByRole('button', { name: /Signed up/ })).toBeNull();
    // The step where people stopped is an expandable button.
    const verified = screen.getByRole('button', { name: /Confirmed email/ });
    expect(verified.getAttribute('aria-expanded')).toBe('false');

    await user.click(verified);
    expect(verified.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('Ann')).toBeTruthy();
    // The removed "No one stopped at this step" message never appears.
    expect(screen.queryByText(/No one stopped/)).toBeNull();
  });
});
