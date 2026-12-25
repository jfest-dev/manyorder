import type { OrderResponse } from './api';

/**
 * Shared, range-agnostic order aggregations. The Dashboard pre-filters the
 * orders it passes in (by a selected time window); the Orders screen passes its
 * full list. Keeping the maths here means the two screens can never drift.
 *
 * Revenue counts a sale: a paid order that is not cancelled, whatever its order
 * status, matching the units-sold rule so unpaid and refunded orders can't inflate
 * it. Refunded and the still-unpaid amount owed (To collect) are surfaced separately
 * as context.
 */

/** A sale is a paid order that is not cancelled, whatever its order status. */
function isSale(o: OrderResponse): boolean {
  return o.status !== 'CANCELLED' && o.paymentStatus === 'PAID';
}

export interface OrderStats {
  totalRevenue: number;
  totalOrders: number;
  refundedAmount: number;
  cancelledCount: number;
  /** Money still owed: unpaid orders that are not cancelled. */
  toCollect: number;
}

export function computeOrderStats(orders: OrderResponse[]): OrderStats {
  let totalRevenue = 0;
  let refundedAmount = 0;
  let cancelledCount = 0;
  let toCollect = 0;
  for (const o of orders) {
    if (isSale(o)) totalRevenue += o.totalAmount;
    if (o.paymentStatus === 'REFUNDED') refundedAmount += o.totalAmount;
    if (o.status === 'CANCELLED') cancelledCount += 1;
    if (o.status !== 'CANCELLED' && o.paymentStatus === 'UNPAID') toCollect += o.totalAmount;
  }
  return { totalRevenue, totalOrders: orders.length, refundedAmount, cancelledCount, toCollect };
}

/** Local-time 'YYYY-MM-DD' key for an ISO datetime, or null if unparseable. */
function dayKey(iso: string): string | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Orders whose local calendar date falls within [start, end], both 'YYYY-MM-DD'
 * and both inclusive (so start === end is a valid single day). Compared as
 * strings, which for 'YYYY-MM-DD' is chronological and timezone-consistent with
 * the rest of this file. Returns [] if the range is invalid (start after end) or
 * either bound is missing; orders with an unparseable createdAt are excluded.
 */
export function ordersInDateRange(orders: OrderResponse[], start: string, end: string): OrderResponse[] {
  if (!start || !end || start > end) return [];
  return orders.filter((o) => {
    const k = dayKey(o.createdAt);
    return k !== null && k >= start && k <= end;
  });
}

export interface TopProduct {
  productName: string;
  units: number;
}

/**
 * Top products by units sold across the given orders, counting quantity on sale
 * (paid, not cancelled) order lines only, grouped by the productName snapshot on
 * each line (so a since-deleted product still reports honestly). Products with
 * zero sold units are omitted. Ties break alphabetically for a stable order.
 */
export function topProductsByUnits(orders: OrderResponse[], limit = 5): TopProduct[] {
  const units = new Map<string, number>();
  for (const o of orders) {
    if (!isSale(o)) continue;
    for (const item of o.items) {
      units.set(item.productName, (units.get(item.productName) ?? 0) + item.quantity);
    }
  }
  return [...units.entries()]
    .map(([productName, u]) => ({ productName, units: u }))
    .filter((p) => p.units > 0)
    .sort((a, b) => b.units - a.units || a.productName.localeCompare(b.productName))
    .slice(0, limit);
}

/** Add days to a 'YYYY-MM-DD' key, returning a new 'YYYY-MM-DD' key (local calendar). */
function addDaysKey(key: string, days: number): string {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

/** Number of calendar days in [start, end] inclusive, or 0 if the range is invalid. */
export function dayCountInclusive(start: string, end: string): number {
  if (!start || !end || start > end) return 0;
  let n = 1;
  for (let k = start; k < end; k = addDaysKey(k, 1)) n++;
  return n;
}

/** The earliest and latest local calendar dates among the orders, or null if there are none
 *  (used for the All time chart span, which has no fixed date range). */
export function ordersDateSpan(orders: OrderResponse[]): { start: string; end: string } | null {
  let start: string | null = null;
  let end: string | null = null;
  for (const o of orders) {
    const k = dayKey(o.createdAt);
    if (k === null) continue;
    if (start === null || k < start) start = k;
    if (end === null || k > end) end = k;
  }
  return start !== null && end !== null ? { start, end } : null;
}

export interface DailyRevenuePoint { date: string; revenue: number; orders: number; }

/**
 * Sale revenue and order count for every calendar day in [start, end] inclusive
 * ('YYYY-MM-DD'). Revenue uses the same sale rule as {@link computeOrderStats} (same
 * module, one rule), so the revenue summed over the range equals
 * computeOrderStats(ordersInDateRange(orders, start, end)).totalRevenue, and the chart can
 * never disagree with the Total Revenue stat card for the same range.
 */
export function dailyRevenueSeries(orders: OrderResponse[], start: string, end: string): DailyRevenuePoint[] {
  if (!start || !end || start > end) return [];
  const revenue = new Map<string, number>();
  const counts = new Map<string, number>();
  for (const o of orders) {
    const k = dayKey(o.createdAt);
    if (k === null || k < start || k > end) continue;
    counts.set(k, (counts.get(k) ?? 0) + 1);
    if (isSale(o)) revenue.set(k, (revenue.get(k) ?? 0) + o.totalAmount);
  }
  const out: DailyRevenuePoint[] = [];
  for (let k = start; k <= end; k = addDaysKey(k, 1)) {
    out.push({ date: k, revenue: revenue.get(k) ?? 0, orders: counts.get(k) ?? 0 });
  }
  return out;
}

/** Order counts grouped by status, for the "Orders by status" card. */
export function orderStatusCounts(orders: OrderResponse[]): { status: OrderResponse['status']; count: number }[] {
  const counts = new Map<OrderResponse['status'], number>();
  for (const o of orders) counts.set(o.status, (counts.get(o.status) ?? 0) + 1);
  return [...counts.entries()].map(([status, count]) => ({ status, count })).sort((a, b) => b.count - a.count);
}
