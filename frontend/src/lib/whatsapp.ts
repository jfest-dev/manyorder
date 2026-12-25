import { formatMoney } from './currency';
import type { OrderStatus, OrderType } from './api';

/** One item line in a WhatsApp order message, with its chosen modifiers + note. */
export interface WaItem {
  quantity: number;
  productName: string;
  subtotal: number;
  modifiers?: { optionName: string }[];
  notes?: string | null;
}

/** One order's lines for a WhatsApp order message (checkout, lookup, or merchant→customer). */
export interface WaOrderSection {
  orderId: number;
  /** "Ready now" / "Pre-order" / null (single order). */
  label?: string | null;
  /** Full replacement for the section's title line, when a caller needs a format the
   *  label mechanism does not produce (e.g. "Order #12 (ready for pickup)"). */
  title?: string | null;
  items: WaItem[];
  subtotal: number;
  deliveryFee: number;
  discountAmount: number;
  /** Delivery fee waived by a free-delivery voucher; 0/omitted otherwise. */
  deliveryDiscount?: number;
  totalAmount: number;
}

export interface WaCombined {
  subtotal: number;
  deliveryFee: number;
  /** When true the fee is unresolved → the total is shown as an estimate. */
  deliveryFeePending?: boolean;
  /** Delivery order: show a "Free" delivery-fee line when the fee is 0 (so the
   *  message matches the panel). Pickup orders leave this unset and omit the line. */
  isDelivery?: boolean;
  discountAmount: number;
  /** Delivery fee discounted by a delivery voucher; 0/omitted otherwise. */
  deliveryDiscount?: number;
  /** True when a FREE_DELIVERY voucher applied (label "Free delivery" vs "Delivery discount"). */
  freeDelivery?: boolean;
  discountCode?: string | null;
  totalAmount: number;
}

/**
 * The shared order body: per-order sections + combined money totals. Used by the
 * checkout confirmation, the order-lookup page, and the merchant "message
 * customer" flow, so a split order always reads the same everywhere.
 */
export function orderSummaryLines(sections: WaOrderSection[], currency: string, combined: WaCombined): string[] {
  const split = sections.length > 1;
  const lines: string[] = [];

  sections.forEach((o) => {
    lines.push(o.title ?? (o.label ? `Order #${o.orderId}: ${o.label}` : `Order #${o.orderId}`));
    o.items.forEach((it) => {
      lines.push(`• ${it.quantity} × ${it.productName}: ${formatMoney(it.subtotal, currency)}`);
      // Sub-lines: the chosen modifiers, then the per-item note.
      if (it.modifiers && it.modifiers.length > 0) {
        lines.push(`    ↳ ${it.modifiers.map((m) => m.optionName).join(', ')}`);
      }
      if (it.notes && it.notes.trim()) lines.push(`    ↳ Note: ${it.notes.trim()}`);
    });
    if (split) lines.push(`Order total: ${formatMoney(o.totalAmount, currency)}`);
    lines.push('');
  });

  // deliveryFee is the net charge; deliveryDiscount is the amount a free-delivery
  // voucher waived. Show the gross fee, then the waiver as its own "off" line so
  // the message reconciles the same way the on-screen breakdown does.
  const deliveryDiscount = combined.deliveryDiscount ?? 0;
  const grossDelivery = combined.deliveryFee + deliveryDiscount;
  lines.push(`Subtotal: ${formatMoney(combined.subtotal, currency)}`);
  if (combined.deliveryFeePending) lines.push('Delivery fee: To be confirmed');
  else if (grossDelivery > 0) lines.push(`Delivery fee: ${formatMoney(grossDelivery, currency)}`);
  else if (combined.isDelivery) lines.push('Delivery fee: Free');
  if (combined.discountAmount > 0) {
    lines.push(`Discount (${combined.discountCode}): ${formatMoney(combined.discountAmount, currency)} off`);
  }
  if (deliveryDiscount > 0) {
    const label = combined.freeDelivery ? 'Free delivery' : 'Delivery discount';
    lines.push(`${label} (${combined.discountCode}): ${formatMoney(deliveryDiscount, currency)} off`);
  }
  const totalLabel = combined.deliveryFeePending ? 'Estimated total' : split ? 'Combined total' : 'Total';
  lines.push(`${totalLabel}: ${formatMoney(combined.totalAmount, currency)}`);

  return lines;
}

/** Inputs for the merchant "message customer" greeting, kept minimal so the wording is pure. */
export interface WaStatusLineParams {
  status: OrderStatus;
  storeName: string;
  /** Customer name, or empty/undefined for the no-name variant. */
  name?: string | null;
  orderType: OrderType;
  /** A split group whose orders are at different statuses: use the group header line. */
  mixed?: boolean;
}

/**
 * The first line of the merchant "message customer" WhatsApp text, chosen by the
 * order status. With a name it opens "Hi {name}! "; without a name it opens with
 * the sentence itself. PENDING keeps today's wording. When `mixed` is set (a split
 * group at different statuses) it returns the group header instead of a single status.
 * Pure so it can be tested on its own.
 */
export function whatsappStatusLine(p: WaStatusLineParams): string {
  const store = p.storeName;
  const name = (p.name ?? '').trim();
  const hi = name ? `Hi ${name}! ` : '';
  if (p.mixed) return `${hi}An update on your orders with ${store}:`;
  const delivery = p.orderType === 'DELIVERY';
  switch (p.status) {
    case 'PENDING':
      return name ? `Hi ${name}! Here's your order with ${store}:` : `Your order with ${store}:`;
    case 'CONFIRMED':
      return `${hi}Your order with ${store} is confirmed.`;
    case 'PREPARING':
      return `${hi}We're preparing your order with ${store}.`;
    case 'READY':
      return delivery
        ? `${hi}Your order with ${store} is ready and will be on its way soon.`
        : `${hi}Your order with ${store} is ready for pickup.`;
    case 'OUT_FOR_DELIVERY':
      return `${hi}Your order with ${store} is on its way.`;
    case 'DELIVERED':
      return `${hi}Your order with ${store} has been delivered. Enjoy!`;
    case 'COMPLETED':
      return `${hi}Thank you for your order with ${store}.`;
    case 'CANCELLED':
      return `${hi}Your order with ${store} has been cancelled.`;
  }
}

/** The short status word for a split group's per-order section title, e.g. "ready for pickup". */
export function whatsappSectionStatusText(status: OrderStatus, orderType: OrderType): string {
  switch (status) {
    case 'PENDING': return 'received';
    case 'CONFIRMED': return 'confirmed';
    case 'PREPARING': return 'preparing';
    case 'READY': return orderType === 'DELIVERY' ? 'ready for delivery' : 'ready for pickup';
    case 'OUT_FOR_DELIVERY': return 'on its way';
    case 'DELIVERED': return 'delivered';
    case 'COMPLETED': return 'completed';
    case 'CANCELLED': return 'cancelled';
  }
}

/** Join order numbers as "#12", "#12 and #13", "#12, #13 and #14". */
function formatOrderNumberList(numbers: number[]): string {
  const tags = numbers.map((n) => `#${n}`);
  if (tags.length <= 1) return tags[0] ?? '';
  if (tags.length === 2) return `${tags[0]} and ${tags[1]}`;
  return `${tags.slice(0, -1).join(', ')} and ${tags[tags.length - 1]}`;
}

/** The order statuses at which an unpaid order should carry a "please pay" line in the
 *  merchant message: the customer has (or is about to have) the goods. */
const PAYMENT_DUE_STATUSES = new Set<OrderStatus>(['READY', 'OUT_FOR_DELIVERY', 'DELIVERED', 'COMPLETED']);

/**
 * The merchant message's first line when every order in the group is refunded, worded
 * ahead of the order status. Returns null when any order is not refunded, so the caller
 * keeps the status line. Names every order of a split group. Pure for testing.
 */
export function whatsappRefundLine(p: {
  storeName: string; name?: string | null; numbers: number[]; paymentStatuses: string[];
}): string | null {
  if (p.numbers.length === 0) return null;
  if (!p.paymentStatuses.every((s) => s === 'REFUNDED')) return null;
  const hi = (p.name ?? '').trim() ? `Hi ${(p.name ?? '').trim()}! ` : '';
  const list = formatOrderNumberList(p.numbers);
  return p.numbers.length === 1
    ? `${hi}Your order ${list} with ${p.storeName} has been refunded. Thank you!`
    : `${hi}Your orders ${list} with ${p.storeName} have been refunded. Thank you!`;
}

/**
 * The merchant message's "please pay" line, shown only when every order in the group is
 * unpaid and at a stage where the customer has the goods (READY onward). Returns null
 * otherwise (paid, refunded, or still being prepared). Pure for testing.
 */
export function whatsappPaymentDueLine(p: {
  statuses: OrderStatus[]; paymentStatuses: string[]; currency: string; total: number;
}): string | null {
  if (p.statuses.length === 0) return null;
  const allUnpaid = p.paymentStatuses.every((s) => s === 'UNPAID');
  const allDue = p.statuses.every((s) => PAYMENT_DUE_STATUSES.has(s));
  if (!allUnpaid || !allDue) return null;
  return `Your total is ${formatMoney(p.total, p.currency)}. Please send payment when you can. Thank you!`;
}

export interface WaCustomerOrder {
  number: number;
  status: string;
  /** The order's payment status; a refund is worded ahead of the order status. */
  paymentStatus?: string;
}

export interface WaCustomerMessageParams {
  storeName: string;
  /** "DELIVERY" means a delivery order; anything else is treated as pickup. */
  orderType: string;
  orders: WaCustomerOrder[];
}

/**
 * The customer's pre-filled WhatsApp text on the order tracking page, worded in
 * the customer's voice with a friendly note for each status. It names every order
 * of a split checkout. A refund is worded ahead of the order status: when every
 * order is refunded, it asks about the refund. Otherwise, when the orders are at
 * different statuses (a cancelled one included), the status is unknown, or the list
 * is empty, it uses a neutral check-in line. Pure so it can be tested on its own.
 */
export function whatsappCustomerMessage(p: WaCustomerMessageParams): string {
  const store = p.storeName;
  const delivery = p.orderType === 'DELIVERY';
  const numbers = p.orders.map((o) => o.number);
  const list = formatOrderNumberList(numbers);
  const single = p.orders.length === 1;
  const word = single ? 'order' : 'orders';
  const checkIn = p.orders.length === 0
    ? `Hi ${store}, I'm checking in on my order. Thank you!`
    : `Hi ${store}, I'm checking in on my ${word} ${list}. Thank you!`;

  if (p.orders.length === 0) return checkIn;

  // A refund takes priority over the order status: when every order is refunded,
  // ask about the refund whatever each order's status is.
  if (p.orders.every((o) => o.paymentStatus === 'REFUNDED')) {
    return single
      ? `Hi ${store}, I saw my order ${list} was refunded. Could you let me know what happened? Thank you!`
      : `Hi ${store}, I saw my orders ${list} were refunded. Could you let me know what happened? Thank you!`;
  }

  const statuses = new Set(p.orders.map((o) => o.status));
  if (statuses.size > 1) return checkIn;

  switch (p.orders[0].status) {
    case 'PENDING':
      return `Hi ${store}, I just placed ${word} ${list}. Thank you!`;
    case 'CONFIRMED':
      return `Hi ${store}, thanks for confirming my ${word} ${list}!`;
    case 'PREPARING':
      return `Hi ${store}, thanks for preparing my ${word} ${list}!`;
    case 'READY':
      if (!delivery) return `Hi ${store}, I'll come to collect my ${word} ${list}. Thank you!`;
      return `Hi ${store}, I saw my ${word} ${list} ${single ? 'is' : 'are'} ready for delivery. Thank you!`;
    case 'OUT_FOR_DELIVERY':
      // A pickup order should never reach this status; fall back to the check-in line.
      if (!delivery) return checkIn;
      return single
        ? `Hi ${store}, I saw my order ${list} is on its way. Thank you!`
        : `Hi ${store}, I saw my orders ${list} are on their way. Thank you!`;
    case 'DELIVERED':
      return `Hi ${store}, I received my ${word} ${list}. Thank you!`;
    case 'COMPLETED':
      return `Hi ${store}, thank you for my ${word} ${list}!`;
    case 'CANCELLED':
      return single
        ? `Hi ${store}, I noticed my order ${list} was cancelled. Could you let me know what happened? Thank you!`
        : `Hi ${store}, I noticed my orders ${list} were cancelled. Could you let me know what happened? Thank you!`;
    default:
      return checkIn;
  }
}

/** Build a wa.me deep link to a phone with a pre-filled message, or null if no phone. */
export function waLink(phone: string | null | undefined, text: string): string | null {
  const digits = (phone ?? '').replace(/\D/g, '');
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

// --- WhatsApp order request (a lead the customer sends; never an order) ------------

/** One requested line for the WhatsApp request message. */
export interface WaRequestItem {
  quantity: number;
  productName: string;
  modifiers?: { optionName: string }[];
  notes?: string | null;
}

export interface WhatsappRequestMessageParams {
  shopName: string;
  items: WaRequestItem[];
  /** Estimate only: the seller confirms the real total when they follow up. */
  totalEstimate: number;
  currency: string;
  customerName: string;
  customerPhone: string;
  fulfilment: 'PICKUP' | 'DELIVERY';
  address?: string | null;
  requestedTime?: string | null;
  notes?: string | null;
  refCode: string;
}

/**
 * The visible labels of the request message, grouped so another language can be
 * added by translating this one object. English for now.
 */
export const WA_REQUEST_TEXT = {
  greeting: (shop: string) => `Hi ${shop}! I'd like to order:`,
  totalEstimate: 'Total (estimate)',
  name: 'Name',
  phone: 'Phone',
  pickup: 'Pickup',
  deliveryTo: 'Delivery to',
  requested: 'Requested',
  notes: 'Notes',
  ref: 'Ref',
} as const;

/**
 * Build the wa.me message body for an order request. It carries the cart, an
 * estimate total, the customer's contact + fulfilment, and a short ref code, but
 * no order number and no tracking link (there is no order yet). One tested
 * function so the storefront and tests agree on the exact text.
 */
export function buildWhatsappRequestMessage(p: WhatsappRequestMessageParams): string {
  const T = WA_REQUEST_TEXT;
  const lines: string[] = [];
  lines.push(T.greeting(p.shopName));
  lines.push('');
  for (const it of p.items) {
    const mods = it.modifiers && it.modifiers.length
      ? ` (${it.modifiers.map((m) => m.optionName).join(', ')})` : '';
    lines.push(`• ${it.quantity}× ${it.productName}${mods}`);
    if (it.notes && it.notes.trim()) lines.push(`  ↳ ${T.notes}: ${it.notes.trim()}`);
  }
  lines.push('');
  lines.push(`${T.totalEstimate}: ${formatMoney(p.totalEstimate, p.currency)}`);
  lines.push('');
  lines.push(`${T.name}: ${p.customerName.trim()}`);
  lines.push(`${T.phone}: ${p.customerPhone.trim()}`);
  if (p.fulfilment === 'DELIVERY') lines.push(`${T.deliveryTo}: ${(p.address ?? '').trim()}`);
  else lines.push(T.pickup);
  if (p.requestedTime && p.requestedTime.trim()) lines.push(`${T.requested}: ${p.requestedTime.trim()}`);
  if (p.notes && p.notes.trim()) lines.push(`${T.notes}: ${p.notes.trim()}`);
  lines.push('');
  lines.push(`${T.ref} ${p.refCode}`);
  return lines.join('\n');
}

// Readable characters for the random part: digits + uppercase letters minus the ones
// that look alike (0/O, 1/I), so a spoken or copied code is unambiguous.
const REF_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/**
 * A short, readable, client-generated reference like "7Q4F2M": six characters from an
 * unambiguous alphabet (letters and digits with the look-alikes 0/O and 1/I removed, so
 * a spoken or copied code can't be misread). Six characters of a 32-symbol alphabet give
 * ~1.07 billion codes, so two customers colliding on one code is vanishingly rare; the
 * server still handles a collision by saving under a fresh code, and keys
 * retry-idempotency on the full request, not the code alone. Older, longer codes already
 * saved stay valid; only newly generated ones use this shorter form.
 */
export function generateRefCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) code += REF_ALPHABET[Math.floor(Math.random() * REF_ALPHABET.length)];
  return code;
}
