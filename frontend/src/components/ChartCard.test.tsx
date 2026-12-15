// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';
import { ChartCard } from './ChartCard';

afterEach(() => cleanup());

const LABELS = ['1 Sep', '2 Sep', '3 Sep'];

describe('ChartCard', () => {
  it('renders an accessible chart with the title and period label', () => {
    render(
      <ChartCard title="Sales over time" periodLabel="Last 7 days" labels={LABELS}
        series={[{ label: 'Sales', values: [10, 20, 15] }]} ariaLabel="Sales over time, last 7 days." />,
    );
    expect(screen.getByRole('heading', { name: 'Sales over time' })).toBeTruthy();
    expect(screen.getByText('Last 7 days')).toBeTruthy();
    const img = screen.getByRole('img');
    expect(img.getAttribute('aria-label')).toBe('Sales over time, last 7 days.');
  });

  it('shows a legend only when there are two series', () => {
    const { rerender } = render(
      <ChartCard title="Chart" labels={LABELS}
        series={[{ label: 'Sales', values: [1, 2, 3] }]} ariaLabel="one series" />,
    );
    // One series: no legend entry for the series label.
    expect(screen.queryByText('Sales')).toBeNull();

    rerender(
      <ChartCard title="Chart" labels={LABELS}
        series={[{ label: 'Orders', values: [1, 2, 3] }, { label: 'Sign-ups', values: [0, 1, 2] }]}
        ariaLabel="two series" />,
    );
    // Two series: both labels appear in the legend.
    expect(screen.getByText('Orders')).toBeTruthy();
    expect(screen.getByText('Sign-ups')).toBeTruthy();
  });

  it('shows the empty label and no chart when there is no data', () => {
    render(<ChartCard title="Sales" labels={[]} series={[]} ariaLabel="empty" emptyLabel="No sales in this period." />);
    expect(screen.getByText('No sales in this period.')).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('shows the quiet note and no chart when a note is given', () => {
    render(
      <ChartCard title="Sales" labels={LABELS} series={[{ label: 'Sales', values: [1, 2, 3] }]}
        ariaLabel="noted" note="Pick a shorter range to see the daily chart." />,
    );
    expect(screen.getByText('Pick a shorter range to see the daily chart.')).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('shows a few evenly spaced x-axis labels (not all), always the first and last', () => {
    const labels = Array.from({ length: 30 }, (_, i) => `d${i}`);
    const { container } = render(
      <ChartCard title="Sales" labels={labels} series={[{ label: 'Sales', values: labels.map((_, i) => i) }]}
        ariaLabel="many points" />,
    );
    const axis = Array.from(container.querySelectorAll('svg text'));
    // Desktop target is about 5 labels, far fewer than the 30 points.
    expect(axis.length).toBeGreaterThan(2);
    expect(axis.length).toBeLessThanOrEqual(5);
    expect(axis[0].textContent).toBe('d0');
    expect(axis[axis.length - 1].textContent).toBe('d29');
  });

  it('reveals a readout with the date and value on pointer move', () => {
    render(
      <ChartCard title="Sales" labels={LABELS} series={[{ label: 'Sales', values: [10, 20, 15] }]}
        ariaLabel="hoverable" formatValue={(v) => `$${v}`} />,
    );
    // No readout until the pointer is on the chart.
    expect(screen.queryByRole('status')).toBeNull();
    const img = screen.getByRole('img');
    fireEvent.pointerMove(img.parentElement as HTMLElement, { clientX: 5 });
    const readout = screen.getByRole('status');
    expect(within(readout).getByText('1 Sep')).toBeTruthy();
    expect(within(readout).getByText('$10')).toBeTruthy();
  });
});
