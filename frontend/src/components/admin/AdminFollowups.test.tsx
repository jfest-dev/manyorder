// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockMatchMedia } from '../../test-utils/matchMedia';

const followups = vi.fn();
const followupSnooze = vi.fn();
const followupDone = vi.fn();
const followupReopen = vi.fn();
const followupContact = vi.fn();

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    adminApi: {
      ...actual.adminApi,
      followups: (p: unknown) => followups(p),
      followupSnooze: (b: unknown) => followupSnooze(b),
      followupDone: (b: unknown) => followupDone(b),
      followupReopen: (b: unknown) => followupReopen(b),
      followupContact: (b: unknown) => followupContact(b),
    },
  };
});

import { FollowupsCard, AdminFollowups } from './AdminFollowups';
import type { AdminFollowupRow, AdminFollowupSummary } from '../../lib/api';

const ADA: AdminFollowupRow = {
  subjectType: 'owner', subjectId: 9, ownerUserId: 9, name: 'Ada Lovelace', email: 'ada@x.com',
  phone: '+6590000000', shopId: null, shopName: null, stage: 'no_shop', waitingDays: 5,
  lastContactAt: null, emailConfirmed: false, signedUpAt: '2026-11-01T00:00:00Z',
  decisionStatus: null, snoozedUntil: null, decidedAt: null,
};
const BEN: AdminFollowupRow = {
  subjectType: 'owner', subjectId: 10, ownerUserId: 10, name: 'Ben Shop', email: 'ben@x.com',
  phone: null, shopId: 3, shopName: 'Ben Cafe', stage: 'no_orders', waitingDays: 12,
  lastContactAt: '2026-11-20T00:00:00Z', emailConfirmed: true, signedUpAt: '2026-10-01T00:00:00Z',
  decisionStatus: null, snoozedUntil: null, decidedAt: null,
};

const SUMMARY: AdminFollowupSummary = {
  stageCounts: { all: 2, no_shop: 1, no_products: 0, no_orders: 1, went_quiet: 0, orders_waiting: 0 },
  tabCounts: { open: 2, snoozed: 0, done: 0 },
  selling: 5, totalOwners: 12, medianDaysToFirstOrder: 27, top: [ADA, BEN],
};

beforeEach(() => {
  cleanup();
  mockMatchMedia(false); // desktop: the detail opens as a centered dialog
  followups.mockReset();
  followupSnooze.mockReset().mockResolvedValue(undefined);
  followupDone.mockReset().mockResolvedValue(undefined);
  followupReopen.mockReset().mockResolvedValue(undefined);
  followupContact.mockReset().mockResolvedValue(undefined);
});

describe('FollowupsCard (dashboard)', () => {
  it('shows the three figures, stage chips with counts, the top list and View all', () => {
    const onViewAll = vi.fn();
    render(<FollowupsCard summary={SUMMARY} onViewAll={onViewAll} onOpenStore={vi.fn()} onChanged={vi.fn()} />);

    expect(screen.getByText('Owners who need help')).toBeTruthy();
    expect(screen.getByText('12')).toBeTruthy(); // owners
    expect(screen.getByText('5')).toBeTruthy();  // selling
    expect(screen.getByText('27')).toBeTruthy(); // median days
    // Stage chips carry the counts.
    expect(screen.getByText('No shop')).toBeTruthy();
    // The two oldest open follow-ups are listed.
    expect(screen.getByText('Ada Lovelace')).toBeTruthy();
    expect(screen.getByText('Ben Shop')).toBeTruthy();
  });

  it('a row opens the detail (with the phone) and Snooze records a decision', async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();
    render(<FollowupsCard summary={SUMMARY} onViewAll={vi.fn()} onOpenStore={vi.fn()} onChanged={onChanged} />);

    await user.click(screen.getByText('Ada Lovelace'));
    // The detail shows the phone (never shown in a row) and the unconfirmed-email note.
    expect(await screen.findByText('+6590000000')).toBeTruthy();
    expect(screen.getByText('Email not confirmed')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Snooze 3 days' }));
    await waitFor(() => expect(followupSnooze).toHaveBeenCalledWith({ subjectType: 'owner', subjectId: 9, stage: 'no_shop', days: 3 }));
    expect(onChanged).toHaveBeenCalled();
  });

  it('View all opens the full section', async () => {
    const user = userEvent.setup();
    const onViewAll = vi.fn();
    render(<FollowupsCard summary={SUMMARY} onViewAll={onViewAll} onOpenStore={vi.fn()} onChanged={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'View all' }));
    expect(onViewAll).toHaveBeenCalledWith();
  });

  it('tolerates a missing summary without crashing', () => {
    render(<FollowupsCard summary={undefined} onViewAll={vi.fn()} onOpenStore={vi.fn()} onChanged={vi.fn()} />);
    expect(screen.getByText('Owners who need help')).toBeTruthy();
  });
});

describe('AdminFollowups (full section)', () => {
  const page = (over: Partial<Awaited<ReturnType<typeof import('../../lib/api').adminApi.followups>>> = {}) => ({
    stageCounts: { all: 2, no_shop: 1, no_products: 0, no_orders: 1, went_quiet: 0, orders_waiting: 0 },
    tabCounts: { open: 2, snoozed: 0, done: 0 },
    content: [ADA, BEN], totalElements: 2, totalPages: 1, page: 1, ...over,
  });

  it('loads the open tab, shows tab and stage counts, and lists rows', async () => {
    followups.mockResolvedValue(page());
    render(<AdminFollowups onOpenStore={vi.fn()} />);

    expect(await screen.findByText('Ada Lovelace')).toBeTruthy();
    expect(screen.getByText('Ben Shop')).toBeTruthy();
    // The first call is the open tab with no stage filter.
    expect(followups).toHaveBeenCalledWith(expect.objectContaining({ tab: 'open', page: 1 }));
    expect(followups.mock.calls[0][0].stage).toBeUndefined();
  });

  it('filters by a stage chip and resets to the first page', async () => {
    followups.mockResolvedValue(page());
    const user = userEvent.setup();
    render(<AdminFollowups onOpenStore={vi.fn()} />);
    await screen.findByText('Ada Lovelace');

    await user.click(screen.getByRole('button', { name: /No orders/ }));
    await waitFor(() => expect(followups).toHaveBeenCalledWith(expect.objectContaining({ tab: 'open', stage: 'no_orders', page: 1 })));
  });

  it('opens the detail from a row and Mark done records a decision', async () => {
    followups.mockResolvedValue(page());
    const user = userEvent.setup();
    render(<AdminFollowups onOpenStore={vi.fn()} />);
    await user.click(await screen.findByText('Ben Shop'));

    await user.click(screen.getByRole('button', { name: 'Mark done' }));
    await waitFor(() => expect(followupDone).toHaveBeenCalledWith({ subjectType: 'owner', subjectId: 10, stage: 'no_orders' }));
  });

  it('opens on a given stage when one is passed in', async () => {
    followups.mockResolvedValue(page());
    render(<AdminFollowups onOpenStore={vi.fn()} initialStage="no_shop" />);
    await waitFor(() => expect(followups).toHaveBeenCalledWith(expect.objectContaining({ stage: 'no_shop' })));
  });
});
