import type { OrderResponse, OrderStatus, OrderType } from './api';
import { matchesAnyTag } from './tags';

/** The status options shown in the Order status filter group. 'NEW' is synthetic
 *  (a storefront order not yet acted on), not a real order status, so it is kept
 *  separate from the state machine and never changes any order's status. */
export type StatusKey = OrderStatus | 'NEW';
export const STATUS_KEYS: StatusKey[] = [
  'NEW', 'PENDING', 'CONFIRMED', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY', 'DELIVERED', 'COMPLETED', 'CANCELLED',
];

export type PaymentKey = 'PAID' | 'UNPAID';
export const PAYMENT_KEYS: PaymentKey[] = ['PAID', 'UNPAID'];

export const TYPE_KEYS: OrderType[] = ['PICKUP', 'DELIVERY'];

export type SourceKey = 'APP' | 'WHATSAPP' | 'MANUAL';
export const SOURCE_KEYS: SourceKey[] = ['APP', 'WHATSAPP', 'MANUAL'];

/** Where an order came from, for the Source filter and the WhatsApp badge.
 *  A WhatsApp-request order is a storefront order carrying a request reference. */
export function sourceOf(o: OrderResponse): SourceKey {
  if (o.whatsappRef) return 'WHATSAPP';
  return o.source === 'MANUAL' ? 'MANUAL' : 'APP';
}

/** A storefront order not yet acted on (still PENDING): the synthetic "New" status. */
export function isNewOrder(o: OrderResponse): boolean {
  return o.source === 'STOREFRONT' && o.status === 'PENDING';
}

export interface OrderFilters {
  statuses: StatusKey[];
  payments: PaymentKey[];
  types: OrderType[];
  sources: SourceKey[];
  /** Selected customer-tag keys (lower-cased), matching orders with ANY ticked tag. */
  tags: string[];
}

export const EMPTY_FILTERS: OrderFilters = { statuses: [], payments: [], types: [], sources: [], tags: [] };

/** Whether an order matches a single filter group, an empty group means "no
 *  restriction", so it matches everything. Groups combine with AND; options within
 *  a group combine with OR. */
function matchesStatus(o: OrderResponse, statuses: StatusKey[]): boolean {
  if (statuses.length === 0) return true;
  return statuses.some((s) => (s === 'NEW' ? isNewOrder(o) : o.status === s));
}
function matchesPayment(o: OrderResponse, payments: PaymentKey[]): boolean {
  if (payments.length === 0) return true;
  return payments.includes(o.paymentStatus as PaymentKey);
}
function matchesType(o: OrderResponse, types: OrderType[]): boolean {
  if (types.length === 0) return true;
  return types.includes(o.orderType);
}
function matchesSource(o: OrderResponse, sources: SourceKey[]): boolean {
  if (sources.length === 0) return true;
  return sources.includes(sourceOf(o));
}

/** All the filter groups together (text search is applied separately). */
export function matchesFilters(o: OrderResponse, f: OrderFilters): boolean {
  return matchesStatus(o, f.statuses) && matchesPayment(o, f.payments)
    && matchesType(o, f.types) && matchesSource(o, f.sources)
    && matchesAnyTag(o.customerTags, f.tags);
}

/** How many filter options are active across all groups: the number on the Filters button. */
export function activeFilterCount(f: OrderFilters): number {
  return f.statuses.length + f.payments.length + f.types.length + f.sources.length + f.tags.length;
}

export function hasAnyFilter(f: OrderFilters): boolean {
  return activeFilterCount(f) > 0;
}

/** Count of orders matching every OTHER group, for a given option in one group, so
 *  each option's count reflects the rest of the active filters (as a facet would). */
export function countForStatus(orders: OrderResponse[], f: OrderFilters, s: StatusKey): number {
  return orders.filter((o) => matchesPayment(o, f.payments) && matchesType(o, f.types) && matchesSource(o, f.sources)
    && (s === 'NEW' ? isNewOrder(o) : o.status === s)).length;
}
export function countForPayment(orders: OrderResponse[], f: OrderFilters, p: PaymentKey): number {
  return orders.filter((o) => matchesStatus(o, f.statuses) && matchesType(o, f.types) && matchesSource(o, f.sources)
    && o.paymentStatus === p).length;
}
export function countForType(orders: OrderResponse[], f: OrderFilters, t: OrderType): number {
  return orders.filter((o) => matchesStatus(o, f.statuses) && matchesPayment(o, f.payments) && matchesSource(o, f.sources)
    && o.orderType === t).length;
}
export function countForSource(orders: OrderResponse[], f: OrderFilters, src: SourceKey): number {
  return orders.filter((o) => matchesStatus(o, f.statuses) && matchesPayment(o, f.payments) && matchesType(o, f.types)
    && sourceOf(o) === src).length;
}

/** Toggle one option within a group, returning a new filters object. */
export function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((x) => x !== value) : [...list, value];
}

export const STATUS_LABEL: Record<StatusKey, string> = {
  NEW: 'New', PENDING: 'Pending', CONFIRMED: 'Confirmed', PREPARING: 'Preparing',
  READY: 'Ready', OUT_FOR_DELIVERY: 'Out for delivery', DELIVERED: 'Delivered',
  COMPLETED: 'Completed', CANCELLED: 'Cancelled',
};
export const PAYMENT_LABEL: Record<PaymentKey, string> = { PAID: 'Paid', UNPAID: 'Unpaid' };
export const TYPE_LABEL: Record<OrderType, string> = { PICKUP: 'Pickup', DELIVERY: 'Delivery' };
export const SOURCE_LABEL: Record<SourceKey, string> = { APP: 'App', WHATSAPP: 'WhatsApp', MANUAL: 'Manual' };

export interface FilterChip { group: keyof OrderFilters; value: string; label: string; }

/** The active filters as a flat list of removable chips (one per selected option). */
export function filterChips(f: OrderFilters): FilterChip[] {
  const chips: FilterChip[] = [];
  for (const s of f.statuses) chips.push({ group: 'statuses', value: s, label: STATUS_LABEL[s] });
  for (const p of f.payments) chips.push({ group: 'payments', value: p, label: PAYMENT_LABEL[p] });
  for (const t of f.types) chips.push({ group: 'types', value: t, label: TYPE_LABEL[t] });
  for (const s of f.sources) chips.push({ group: 'sources', value: s, label: SOURCE_LABEL[s] });
  return chips;
}
