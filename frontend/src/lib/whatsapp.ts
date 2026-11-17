import { formatMoney } from './currency';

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
    lines.push(o.label ? `Order #${o.orderId}: ${o.label}` : `Order #${o.orderId}`);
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
  /** Estimate only — the seller confirms the real total when they follow up. */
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
 * estimate total, the customer's contact + fulfilment, and a short ref code — but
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
