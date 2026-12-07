// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// AdminAnalytics keeps its range in local state and has no router, so a range change can
// neither add a history entry nor scroll the page. This guards that it stays that way.

const analytics = vi.fn();
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return { ...actual, adminApi: { ...actual.adminApi, analytics: (p: unknown) => analytics(p) } };
});

import { AdminAnalytics } from './AdminAnalytics';

const PAYLOAD = {
  window: { range: '30d', fromDate: '2026-10-01', toDate: '2026-10-30', fromUtc: '2026-09-30T16:00:00Z', toUtc: '2026-10-30T16:00:00Z', compare: false, prevFromUtc: null, prevToUtc: null },
  orders: { total: 0, previousTotal: null, byCurrency: [], byDay: [], byStatus: {}, delivery: 0, pickup: 0, guest: 0, cancelled: 0, withDiscount: 0, topStores: [] },
  stores: { newInRange: 0, previousNewInRange: null, active: 0, suspended: 0, archived: 0, firstProductInRange: 0, firstOrderInRange: 0 },
  people: { signIns: 0, signUps: 0, signUpsByMethod: {}, emailVerified: 0, failedSignIns: 0, accountsLocked: 0, passwordResetsRequested: 0, activeOwners7d: 0, activeOwners30d: 0 },
  funnel: { steps: [] },
  snapshot: { outOfStockProducts: 0 },
  timingsMs: { total: 0 },
};

let scrollY = 0;
let scrollToSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  cleanup();
  scrollY = 0;
  analytics.mockReset().mockResolvedValue(PAYLOAD);
  window.matchMedia = ((q: string) => ({
    matches: false, media: q, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {},
    addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  } as unknown as MediaQueryList));
  Object.defineProperty(window, 'scrollY', { configurable: true, get: () => scrollY });
  scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(((...args: unknown[]) => {
    const y = typeof args[0] === 'number' ? (args[1] as number) : ((args[0] as { top?: number })?.top ?? 0);
    scrollY = y ?? 0;
  }) as typeof window.scrollTo);
});

afterEach(() => { vi.restoreAllMocks(); });

const scrolledToTop = () => scrollToSpy.mock.calls.some((c) => c[0] === 0 && c[1] === 0);

describe('AdminAnalytics: changing the range keeps the page where it is', () => {
  it('does not scroll to the top when the range changes', async () => {
    const user = userEvent.setup();
    render(<AdminAnalytics onOpenStore={vi.fn()} />);
    await waitFor(() => expect(analytics).toHaveBeenCalled());

    scrollY = 260;
    await user.click(screen.getByRole('button', { name: 'Date range' }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Today' }));

    expect(scrolledToTop()).toBe(false);
    expect(scrollY).toBe(260);
  });
});
