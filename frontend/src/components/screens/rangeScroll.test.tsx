// @vitest-environment jsdom
import { MemoryRouter, useLocation, useNavigationType } from 'react-router-dom';
import { useEffect } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// Principle 5 on the merchant side: changing a date range never scrolls the page. The
// Dashboard ranges are in-page state (no navigation at all); the Orders filters edit the
// URL in place (replace), so no history entry is added and Back is not polluted.

const listMock = vi.fn();
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return { ...actual, ordersApi: { ...actual.ordersApi, list: (...a: unknown[]) => listMock(...a) } };
});

import { Dashboard } from './Dashboard';
import { Orders } from './Orders';
import type { Store } from '../../App';

const STORE = { id: '1', name: 'Kiri Brew', slug: 'kiri', color: '#000', currency: 'SGD' } as Store;

const navLog: string[] = [];
function NavProbe() {
  const navType = useNavigationType();
  const location = useLocation();
  useEffect(() => { navLog.push(navType); }, [location.key, navType]);
  return null;
}

let scrollY = 0;
let scrollToSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  cleanup();
  navLog.length = 0;
  scrollY = 0;
  listMock.mockReset().mockResolvedValue([]);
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

describe('Merchant Dashboard: changing a date range keeps the page where it is', () => {
  it('does not scroll and adds no navigation when the main range changes', async () => {
    const user = userEvent.setup();
    render(<Dashboard store={STORE} onNavigate={vi.fn()} />);
    await waitFor(() => expect(listMock).toHaveBeenCalled());

    scrollY = 300;
    await user.click(screen.getByRole('button', { name: 'Date range' }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Today' }));

    expect(scrolledToTop()).toBe(false);
    expect(scrollY).toBe(300);
  });
});

describe('Merchant Orders: changing the date range keeps the page where it is', () => {
  it('replaces the URL in place (no history entry) and does not scroll', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><Orders store={STORE} onNavigate={vi.fn()} /><NavProbe /></MemoryRouter>);
    await waitFor(() => expect(listMock).toHaveBeenCalled());
    navLog.length = 0;

    scrollY = 300;
    await user.click(screen.getByRole('button', { name: /Filters/ }));
    const panel = await screen.findByRole('dialog', { name: 'Filters' });
    await user.click(within(panel).getByRole('button', { name: 'Date range' }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Today' }));

    expect(scrolledToTop()).toBe(false);
    expect(scrollY).toBe(300);
    expect(navLog).toContain('REPLACE');
    expect(navLog).not.toContain('PUSH');
  });
});
