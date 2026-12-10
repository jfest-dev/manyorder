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
const remindOwner = vi.fn();
const remindSignup = vi.fn();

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
      remindOwner: (id: number, b: unknown) => remindOwner(id, b),
      remindSignup: (id: number, b: unknown) => remindSignup(id, b),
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

// A confirmed owner with no shop (the remind-signup path), and an owner-with-shop row.
const CAM: AdminFollowupRow = {
  subjectType: 'owner', subjectId: 11, ownerUserId: 11, name: 'Cam Early', email: 'cam@x.com',
  phone: null, shopId: null, shopName: null, stage: 'no_shop', waitingDays: 4,
  lastContactAt: null, emailConfirmed: true, signedUpAt: '2026-11-05T00:00:00Z',
  decisionStatus: null, snoozedUntil: null, decidedAt: null,
};
const NOEMAIL: AdminFollowupRow = { ...BEN, subjectId: 20, ownerUserId: 20, name: 'No Email', email: null };

beforeEach(() => {
  cleanup();
  mockMatchMedia(false); // desktop: the detail opens as a centered dialog
  followups.mockReset();
  followupSnooze.mockReset().mockResolvedValue(undefined);
  followupDone.mockReset().mockResolvedValue(undefined);
  followupReopen.mockReset().mockResolvedValue(undefined);
  followupContact.mockReset().mockResolvedValue(undefined);
  remindOwner.mockReset().mockResolvedValue({ emailSent: true, remindedAt: new Date().toISOString() });
  remindSignup.mockReset().mockResolvedValue({ emailSent: true, remindedAt: new Date().toISOString() });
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

describe('FollowupDetail: send email reminder', () => {
  const openDetail = async (row: AdminFollowupRow) => {
    const user = userEvent.setup();
    render(<FollowupsCard summary={{ ...SUMMARY, top: [row] }} onViewAll={vi.fn()} onOpenStore={vi.fn()} onChanged={vi.fn()} />);
    await user.click(screen.getByText(row.name));
    return user;
  };

  it('an owner with a shop opens the preview and Send calls remind-owner for that shop', async () => {
    const user = await openDetail(BEN); // no_orders, shopId 3
    await user.click(screen.getByRole('button', { name: 'Send email' }));
    expect(screen.getByRole('button', { name: 'Send' })).toBeTruthy(); // the preview is open
    expect(remindOwner).not.toHaveBeenCalled(); // not sent until Send is pressed
    await user.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(remindOwner).toHaveBeenCalledWith(3, expect.objectContaining({ subject: expect.any(String), message: expect.any(String) })));
    expect(remindSignup).not.toHaveBeenCalled();
  });

  it('an owner with no shop uses remind-signup', async () => {
    const user = await openDetail(CAM); // no_shop, confirmed email
    await user.click(screen.getByRole('button', { name: 'Send email' }));
    await user.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(remindSignup).toHaveBeenCalledWith(11, expect.objectContaining({ subject: expect.any(String), message: expect.any(String) })));
    expect(remindOwner).not.toHaveBeenCalled();
  });

  it('shows the server rate-limit message in the dialog and keeps it open', async () => {
    const { ApiError } = await import('../../lib/api');
    remindOwner.mockRejectedValue(new ApiError(429, 'This owner was already reminded in the last 3 days.'));
    const user = await openDetail(BEN);
    await user.click(screen.getByRole('button', { name: 'Send email' }));
    await user.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(screen.getByText(/already reminded in the last 3 days/)).toBeTruthy());
    expect(screen.getByRole('button', { name: 'Send' })).toBeTruthy(); // still open to retry or cancel
  });

  it('Cancel sends nothing', async () => {
    const user = await openDetail(BEN);
    await user.click(screen.getByRole('button', { name: 'Send email' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(remindOwner).not.toHaveBeenCalled();
  });

  it('shows the stage hint and a Copy email button that confirms', async () => {
    const user = await openDetail(BEN); // no_orders
    expect(screen.getByText('Check in and help them share their shop link.')).toBeTruthy();
    const copy = screen.getByRole('button', { name: 'Copy' });
    await user.click(copy);
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeTruthy();
  });

  it('hides Send email when the owner has no email, and for an unconfirmed no-shop owner', async () => {
    await openDetail(NOEMAIL);
    expect(screen.queryByRole('button', { name: 'Send email' })).toBeNull();
    cleanup();
    await openDetail(ADA); // no_shop, email not confirmed
    expect(screen.queryByRole('button', { name: 'Send email' })).toBeNull();
  });
});

describe('Last contact as a relative phrase', () => {
  it('shows Never and Today on the card, not an exact date', () => {
    const fresh: AdminFollowupRow = { ...BEN, subjectId: 30, name: 'Fresh Contact', waitingDays: 3, lastContactAt: new Date().toISOString() };
    render(<FollowupsCard summary={{ ...SUMMARY, top: [ADA, fresh] }} onViewAll={vi.fn()} onOpenStore={vi.fn()} onChanged={vi.fn()} />);
    expect(screen.getByText(/Never/)).toBeTruthy();   // ADA has no contact
    expect(screen.getByText(/Today/)).toBeTruthy();    // the fresh row was contacted just now
  });

  it('shows the relative phrase in the full list column', async () => {
    followups.mockResolvedValue({
      stageCounts: { all: 1 }, tabCounts: { open: 1, snoozed: 0, done: 0 },
      content: [ADA], totalElements: 1, totalPages: 1, page: 1,
    });
    render(<AdminFollowups onOpenStore={vi.fn()} />);
    await screen.findByText('Ada Lovelace');
    expect(screen.getByText('Never')).toBeTruthy();
  });
});

describe('Per-stage email templates', () => {
  // Open the detail by clicking the given text, then open the email preview.
  const openPreview = async (row: AdminFollowupRow, clickText: string) => {
    const user = userEvent.setup();
    render(<FollowupsCard summary={{ ...SUMMARY, top: [row] }} onViewAll={vi.fn()} onOpenStore={vi.fn()} onChanged={vi.fn()} />);
    await user.click(screen.getByText(clickText));
    await user.click(screen.getByRole('button', { name: 'Send email' }));
    return user;
  };
  // Subject input first, message textarea second.
  const fields = () => screen.getAllByRole('textbox') as (HTMLInputElement | HTMLTextAreaElement)[];
  const shopRow = (stage: string, over: Partial<AdminFollowupRow> = {}): AdminFollowupRow =>
    ({ ...BEN, stage, ...over });

  it('no_shop opens the signup template with the owner name', async () => {
    await openPreview(CAM, 'Cam Early'); // no_shop, confirmed email
    const [subject, message] = fields();
    expect(subject.value).toBe('Cam Early, your shop is a few minutes away');
    expect(message.value).toContain('Thanks for signing up to ManyOrder!');
    expect(message.value.endsWith('Warm regards,\nThe ManyOrder team')).toBe(true);
    expect(remindSignup).not.toHaveBeenCalled(); // nothing sent yet
  });

  it('no_products fills the shop name', async () => {
    await openPreview(shopRow('no_products', { shopName: 'Tea House' }), 'Tea House');
    const [subject, message] = fields();
    expect(subject.value).toBe('Tea House is ready for its first product');
    expect(message.value).toContain('Your shop Tea House is set up.');
  });

  it('no_orders opens the share template with the numbered list', async () => {
    await openPreview(shopRow('no_orders', { shopName: 'Tea House' }), 'Tea House');
    const [subject, message] = fields();
    expect(subject.value).toBe('Time to share Tea House with your first customers');
    expect(message.value).toContain('1. Send your shop link');
    expect(message.value).toContain('3. Create a small first-order discount in Marketing');
  });

  it('orders_waiting opens the waiting template for a shop subject', async () => {
    await openPreview(shopRow('orders_waiting', { subjectType: 'shop', shopName: 'Tea House' }), 'Ben Shop');
    const [subject, message] = fields();
    expect(subject.value).toBe('A customer is waiting at Tea House');
    expect(message.value).toContain('waiting for you to confirm');
  });

  it('falls back to "there" for a missing name', async () => {
    await openPreview(shopRow('no_products', { name: '', shopName: 'Tea House' }), 'Tea House');
    const [, message] = fields();
    expect(message.value.startsWith('Hi there,')).toBe(true);
  });

  it('falls back to "your shop" for a missing shop name', async () => {
    await openPreview(shopRow('went_quiet', { name: 'Dee', shopName: null }), 'Dee');
    const [subject, message] = fields();
    expect(subject.value).toBe('How are things at your shop?');
    expect(message.value).toContain('We noticed your shop');
  });

  it('the preview stays editable and sends the edited text', async () => {
    const user = await openPreview(shopRow('no_orders', { shopName: 'Tea House' }), 'Tea House');
    const [, message] = fields();
    await user.clear(message);
    await user.type(message, 'My own words.');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(remindOwner).toHaveBeenCalledWith(3, expect.objectContaining({ message: 'My own words.' })));
  });
});
