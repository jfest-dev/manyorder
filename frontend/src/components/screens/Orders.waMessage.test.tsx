// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

const listMock = vi.fn();

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return {
    ...actual,
    ordersApi: { ...actual.ordersApi, list: () => listMock() },
  };
});

import { Orders } from './Orders';
import type { OrderResponse, OrderStatus } from '../../lib/api';
import type { Store } from '../../App';

const item = { quantity: 1, productName: 'Latte', lineSubtotal: 6, modifiers: [], notes: null };

const base = {
  customerId: null, customerName: null, merchantId: 1, merchantName: 'Kiri Brew',
  paymentStatus: 'UNPAID', paymentMethod: null, paymentReference: null,
  contactName: 'Mei', contactPhone: '+6590000001', contactEmail: null,
  orderType: 'PICKUP', deliveryAddress: null, notes: null, whatsappRef: null,
  createdAt: '2026-11-08T00:00:00Z', subtotal: 6, deliveryFee: 0, deliveryFeePending: false,
  discountAmount: 0, deliveryDiscount: 0, discountCode: null, orderGroupId: null, totalAmount: 6,
  source: 'MANUAL', customerTags: [], items: [item],
};

const order = (over: Partial<OrderResponse>): OrderResponse => ({ ...base, ...over } as unknown as OrderResponse);

const STORE = { id: '1', name: 'Kiri Brew', slug: 'kiri', color: '#000', currency: 'SGD' } as Store;

const renderOrders = () => render(<MemoryRouter><Orders store={STORE} onNavigate={() => {}} /></MemoryRouter>);

beforeEach(() => {
  cleanup();
  window.matchMedia = ((q: string) => ({
    matches: false, media: q, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {},
    addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  } as unknown as MediaQueryList));
});

function rowFor(id: number): HTMLElement {
  const rows = Array.from(document.querySelectorAll('.mo-table tbody tr')) as HTMLElement[];
  const r = rows.find((tr) => !tr.className.includes('detail') && tr.textContent?.includes(`#${id}`));
  if (!r) throw new Error(`row ${id} not found`);
  return r;
}

async function awaitRow(id: number): Promise<void> {
  await waitFor(() => rowFor(id));
}

/** Expand the row and read the pre-filled WhatsApp message as its lines. */
async function messageLines(user: ReturnType<typeof userEvent.setup>, id: number): Promise<string[]> {
  await user.click(rowFor(id));
  const link = await screen.findByRole('link', { name: /Message customer on WhatsApp/ });
  const href = link.getAttribute('href') || '';
  const text = decodeURIComponent(href.split('text=')[1] || '');
  return text.split('\n');
}

/** The items + totals block: the lines between the greeting (+ blank) and the Fulfilment line. */
function block(lines: string[]): string[] {
  const fi = lines.findIndex((l) => l.startsWith('Fulfilment:'));
  return lines.slice(2, fi);
}

const EXPECTED_PICKUP_BLOCK = ['Order #700', '• 1 × Latte: S$6.00', '', 'Subtotal: S$6.00', 'Total: S$6.00', ''];

const FIRST_LINE: Record<OrderStatus, string> = {
  PENDING: 'Hi Mei! Here\'s your order with Kiri Brew:',
  CONFIRMED: 'Hi Mei! Your order with Kiri Brew is confirmed.',
  PREPARING: 'Hi Mei! We\'re preparing your order with Kiri Brew.',
  READY: 'Hi Mei! Your order with Kiri Brew is ready for pickup.',
  OUT_FOR_DELIVERY: 'Hi Mei! Your order with Kiri Brew is on its way.',
  DELIVERED: 'Hi Mei! Your order with Kiri Brew has been delivered. Enjoy!',
  COMPLETED: 'Hi Mei! Thank you for your order with Kiri Brew.',
  CANCELLED: 'Hi Mei! Your order with Kiri Brew has been cancelled.',
};

describe('Orders WhatsApp message: single order follows the status', () => {
  (Object.keys(FIRST_LINE) as OrderStatus[]).forEach((status) => {
    it(`${status}: greeting follows the status and the items/totals block is unchanged`, async () => {
      // Paid, so neither the payment-due nor the refund line is added: this isolates the
      // greeting and the items/totals block, which the payment work must leave untouched.
      listMock.mockReset().mockResolvedValue([order({ id: 700, status, paymentStatus: 'PAID' })]);
      const user = userEvent.setup();
      renderOrders();
      await awaitRow(700);
      const lines = await messageLines(user, 700);
      expect(lines[0]).toBe(FIRST_LINE[status]);
      expect(lines[1]).toBe('');
      expect(block(lines)).toEqual(EXPECTED_PICKUP_BLOCK);
      // Fulfilment and address lines are untouched.
      expect(lines).toContain('Fulfilment: Pickup');
    });
  });

  it('without a name the greeting opens with the sentence itself', async () => {
    listMock.mockReset().mockResolvedValue([order({ id: 700, status: 'CONFIRMED', contactName: null, customerName: null })]);
    const user = userEvent.setup();
    renderOrders();
    await awaitRow(700);
    const lines = await messageLines(user, 700);
    expect(lines[0]).toBe('Your order with Kiri Brew is confirmed.');
    expect(block(lines)).toEqual(EXPECTED_PICKUP_BLOCK);
  });

  it('READY delivery reads the delivery wording and keeps the address line', async () => {
    listMock.mockReset().mockResolvedValue([order({ id: 700, status: 'READY', orderType: 'DELIVERY', deliveryAddress: '1 Main St' })]);
    const user = userEvent.setup();
    renderOrders();
    await awaitRow(700);
    const lines = await messageLines(user, 700);
    expect(lines[0]).toBe('Hi Mei! Your order with Kiri Brew is ready and will be on its way soon.');
    expect(lines).toContain('• 1 × Latte: S$6.00');
    expect(lines).toContain('Fulfilment: Delivery');
    expect(lines).toContain('Address: 1 Main St');
  });
});

describe('Orders WhatsApp message: payment and refund lines', () => {
  it('an unpaid order at a collect stage adds a please-pay line after the greeting', async () => {
    listMock.mockReset().mockResolvedValue([order({ id: 700, status: 'READY', paymentStatus: 'UNPAID' })]);
    const user = userEvent.setup();
    renderOrders();
    await awaitRow(700);
    const lines = await messageLines(user, 700);
    expect(lines[0]).toBe('Hi Mei! Your order with Kiri Brew is ready for pickup.');
    expect(lines[1]).toBe('Your total is S$6.00. Please send payment when you can. Thank you!');
    expect(lines[2]).toBe('');
    // The items and totals block still follows after the payment line, unchanged.
    expect(lines.slice(3, lines.findIndex((l) => l.startsWith('Fulfilment:')))).toEqual(EXPECTED_PICKUP_BLOCK);
  });

  it('an unpaid order before READY gets no payment line', async () => {
    listMock.mockReset().mockResolvedValue([order({ id: 700, status: 'PREPARING', paymentStatus: 'UNPAID' })]);
    const user = userEvent.setup();
    renderOrders();
    await awaitRow(700);
    const lines = await messageLines(user, 700);
    expect(lines[1]).toBe('');
    expect(lines.some((l) => l.includes('send payment'))).toBe(false);
  });

  it('a paid order at a collect stage gets no payment line', async () => {
    listMock.mockReset().mockResolvedValue([order({ id: 700, status: 'READY', paymentStatus: 'PAID' })]);
    const user = userEvent.setup();
    renderOrders();
    await awaitRow(700);
    const lines = await messageLines(user, 700);
    expect(lines.some((l) => l.includes('send payment'))).toBe(false);
  });

  it('a refunded order is worded as a refund, ahead of the status', async () => {
    listMock.mockReset().mockResolvedValue([order({ id: 700, status: 'COMPLETED', paymentStatus: 'REFUNDED' })]);
    const user = userEvent.setup();
    renderOrders();
    await awaitRow(700);
    const lines = await messageLines(user, 700);
    expect(lines[0]).toBe('Hi Mei! Your order #700 with Kiri Brew has been refunded. Thank you!');
    expect(lines.some((l) => l.includes('send payment'))).toBe(false);
  });

  it('a split group all unpaid at collect stages adds one combined please-pay line', async () => {
    listMock.mockReset().mockResolvedValue([
      order({ id: 710, status: 'READY', paymentStatus: 'UNPAID', orderGroupId: 'g3' }),
      order({ id: 711, status: 'COMPLETED', paymentStatus: 'UNPAID', orderGroupId: 'g3' }),
    ]);
    const user = userEvent.setup();
    renderOrders();
    await awaitRow(710);
    const lines = await messageLines(user, 710);
    expect(lines[1]).toBe('Your total is S$12.00. Please send payment when you can. Thank you!');
  });

  it('a split group all refunded uses the plural refund line', async () => {
    listMock.mockReset().mockResolvedValue([
      order({ id: 710, status: 'COMPLETED', paymentStatus: 'REFUNDED', orderGroupId: 'g4' }),
      order({ id: 711, status: 'CANCELLED', paymentStatus: 'REFUNDED', orderGroupId: 'g4' }),
    ]);
    const user = userEvent.setup();
    renderOrders();
    await awaitRow(710);
    const lines = await messageLines(user, 710);
    expect(lines[0]).toBe('Hi Mei! Your orders #710 and #711 with Kiri Brew have been refunded. Thank you!');
  });
});

describe('Orders WhatsApp message: split group', () => {
  it('same status across the group uses the single status line and plain section titles', async () => {
    listMock.mockReset().mockResolvedValue([
      order({ id: 710, status: 'CONFIRMED', orderGroupId: 'g1' }),
      order({ id: 711, status: 'CONFIRMED', orderGroupId: 'g1' }),
    ]);
    const user = userEvent.setup();
    renderOrders();
    await awaitRow(710);
    const lines = await messageLines(user, 710);
    expect(lines[0]).toBe('Hi Mei! Your order with Kiri Brew is confirmed.');
    expect(lines).toContain('Order #710');
    expect(lines).toContain('Order #711');
    // No status word in the titles when the group shares one status.
    expect(lines.some((l) => l.includes('(confirmed)'))).toBe(false);
    expect(lines).toContain('Combined total: S$12.00');
  });

  it('different statuses use the update header and a status word in each section title', async () => {
    listMock.mockReset().mockResolvedValue([
      order({ id: 710, status: 'CONFIRMED', orderGroupId: 'g2' }),
      order({ id: 711, status: 'READY', orderType: 'PICKUP', orderGroupId: 'g2' }),
    ]);
    const user = userEvent.setup();
    renderOrders();
    await awaitRow(710);
    const lines = await messageLines(user, 710);
    expect(lines[0]).toBe('Hi Mei! An update on your orders with Kiri Brew:');
    expect(lines).toContain('Order #710 (confirmed)');
    expect(lines).toContain('Order #711 (ready for pickup)');
    expect(lines).toContain('Combined total: S$12.00');
  });
});
