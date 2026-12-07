import { OrderStatus, PaymentStatus } from '../lib/api';

const ORDER_STATUS_STYLES: Record<OrderStatus, { bg: string; fg: string; label: string }> = {
  PENDING:          { bg: '#FEF3C7', fg: '#B45309', label: 'Pending' },
  CONFIRMED:        { bg: '#DBEAFE', fg: '#1D4ED8', label: 'Confirmed' },
  PREPARING:        { bg: '#E0E7FF', fg: '#4338CA', label: 'Preparing' },
  READY:            { bg: '#CFFAFE', fg: '#0E7490', label: 'Ready' },
  OUT_FOR_DELIVERY: { bg: '#FDE68A', fg: '#92400E', label: 'Out for delivery' },
  DELIVERED:        { bg: '#D1FAE5', fg: '#047857', label: 'Delivered' },
  COMPLETED:        { bg: '#D1FAE5', fg: '#047857', label: 'Completed' },
  CANCELLED:        { bg: '#FEE2E2', fg: '#B91C1C', label: 'Cancelled' },
};

const PAYMENT_STATUS_STYLES: Record<PaymentStatus, { bg: string; fg: string; label: string }> = {
  UNPAID:   { bg: '#FEF3C7', fg: '#B45309', label: 'Unpaid' },
  PAID:     { bg: '#D1FAE5', fg: '#047857', label: 'Paid' },
  REFUNDED: { bg: '#F3F4F6', fg: '#4B5563', label: 'Refunded' },
};

/** A merchant/shop account state, as admins see it on store pages and lists. */
export type MerchantStatus = 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED';

// Guideline shop-status colours (design guideline §2): Active uses Success, Suspended
// uses Danger, Archived is the grey neutral tag (grey text on the background grey with a
// 1px line border). The greys come from the existing neutral tokens, not fresh hex.
const MERCHANT_STATUS_STYLES: Record<MerchantStatus, { bg: string; fg: string; label: string; border?: string }> = {
  ACTIVE:    { bg: '#ECFDF5', fg: '#065F46', label: 'Active' },
  SUSPENDED: { bg: '#FEE2E2', fg: '#B91C1C', label: 'Suspended' },
  ARCHIVED:  { bg: 'var(--tag-neutral)', fg: 'var(--text-muted)', label: 'Archived', border: '1px solid var(--border-strong)' },
};

function Pill({ bg, fg, label, border }: { bg: string; fg: string; label: string; border?: string }) {
  return (
    <span
      className="text-xs"
      style={{
        background: bg,
        color: fg,
        padding: '4px 10px',
        borderRadius: 'var(--radius-pill)',
        fontWeight: 600,
        whiteSpace: 'nowrap',
        border,
      }}
    >
      {label}
    </span>
  );
}

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return <Pill {...ORDER_STATUS_STYLES[status]} />;
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  return <Pill {...PAYMENT_STATUS_STYLES[status]} />;
}

/** Shop account-state pill. Pass `label` to override the default wording (e.g. an
 *  ARCHIVED shop is shown as "Deleted by owner" on store pages); the colour is fixed
 *  by `status` so the three states look the same everywhere they appear. */
export function MerchantStatusBadge({ status, label }: { status: MerchantStatus; label?: string }) {
  const s = MERCHANT_STATUS_STYLES[status];
  return <Pill bg={s.bg} fg={s.fg} border={s.border} label={label ?? s.label} />;
}

export function orderStatusLabel(status: OrderStatus) {
  return ORDER_STATUS_STYLES[status].label;
}
