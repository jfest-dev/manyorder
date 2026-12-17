import { formatMoney } from './currency';
import type { PublicOffer } from './api';

/** The offer's headline value, e.g. "10% off", "$5.00 off", "Free delivery",
 *  "20% off delivery" / "$3.00 off delivery" for a partial delivery discount. */
export function offerValueLabel(o: PublicOffer, currency: string): string {
  if (o.type === 'FREE_DELIVERY') return 'Free delivery';
  const base = o.type === 'PERCENTAGE' ? `${o.value}% off` : `${formatMoney(o.value, currency)} off`;
  return o.appliesToDelivery ? `${base} delivery` : base;
}

/** One short word for what the offer applies to: "Delivery" for any delivery
 *  discount, "Whole order" for a store-wide one, otherwise "Selected items".
 *  Never a product name or a product count. */
export function offerScopeWord(o: PublicOffer): string {
  if (o.type === 'FREE_DELIVERY' || o.appliesToDelivery) return 'Delivery';
  return o.storeWide ? 'Whole order' : 'Selected items';
}

/** The minimum-spend line for an offer card: "Min. spend S$20.00" when one is
 *  set, otherwise "No min. spend". */
export function offerMinSpendLine(o: PublicOffer, currency: string): string {
  return o.minSpend != null && o.minSpend > 0
    ? `Min. spend ${formatMoney(o.minSpend, currency)}`
    : 'No min. spend';
}

/** "Valid until 31 Dec" from the offer's end date (day and short month; the year
 *  is added only when it is not the current year), or '' when there's no end date.
 *  A card shows "No expiry" in place of the empty string. */
export function offerExpiry(o: PublicOffer): string {
  if (!o.endsAt) return '';
  const d = new Date(o.endsAt);
  if (Number.isNaN(d.getTime())) return '';
  const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };
  if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
  return `Valid until ${d.toLocaleDateString(undefined, opts)}`;
}
