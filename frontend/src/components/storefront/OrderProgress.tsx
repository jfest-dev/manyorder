/**
 * Shared order progress UI, used by the order placed page, the track order page
 * and (compact) the My orders list, so the three always look the same.
 *
 * Done dots and the lines into them are black, the current dot is a black ring
 * with a bold label, later dots are a grey outline. DELIVERED and COMPLETED mean
 * every step is done (no ring). A cancelled order shows no bar at all.
 */
const BLACK = '#000000';
const GREY = 'var(--border-subtle)';

// One shared rank per status, so a step is "done" once the order has reached a
// status at or past the status that step stands for.
const STATUS_RANK: Record<string, number> = {
  PENDING: 0, CONFIRMED: 1, PREPARING: 2, READY: 3, OUT_FOR_DELIVERY: 4, DELIVERED: 5, COMPLETED: 6,
};
// Pickup never goes out for delivery, so READY (prepared and waiting) is its last step.
const PICKUP_STEPS = [
  { label: 'Received', rank: 0 },
  { label: 'Confirmed', rank: 1 },
  { label: 'Preparing', rank: 2 },
  { label: 'Ready', rank: 3 },
];
// Delivery has no Ready step: a READY delivery order (rank 3) still shows Preparing
// as the furthest reached step, with Out for delivery next.
const DELIVERY_STEPS = [
  { label: 'Received', rank: 0 },
  { label: 'Confirmed', rank: 1 },
  { label: 'Preparing', rank: 2 },
  { label: 'Out for delivery', rank: 4 },
  { label: 'Delivered', rank: 5 },
];

type Step = { label: string; rank: number };

function progressState(status: string, delivery: boolean): { steps: Step[]; active: number; allDone: boolean } {
  const steps = delivery ? DELIVERY_STEPS : PICKUP_STEPS;
  const rank = STATUS_RANK[status] ?? 0;
  const allDone = status === 'COMPLETED' || status === 'DELIVERED';
  // The active step is the furthest one the order's status has reached.
  let active = 0;
  for (let i = 0; i < steps.length; i++) if (steps[i].rank <= rank) active = i;
  return { steps, active, allDone };
}

/** True when an order is cancelled (the caller shows a notice instead of a bar). */
export function isCancelled(status: string): boolean {
  return status === 'CANCELLED';
}

/** True when an order has reached an end state: delivered, completed or cancelled (not READY). */
export function isFinished(status: string): boolean {
  return status === 'COMPLETED' || status === 'DELIVERED' || status === 'CANCELLED';
}

/** Short stage name for compact rows: the current step, or the end/cancelled word. */
export function stageName(status: string, delivery: boolean): string {
  if (status === 'CANCELLED') return 'Cancelled';
  if (status === 'COMPLETED') return 'Completed';
  if (status === 'DELIVERED') return 'Delivered';
  const { steps, active } = progressState(status, delivery);
  return steps[active].label;
}

/** The full round-dot progress bar with labels. */
export function OrderProgress({ status, delivery }: { status: string; delivery: boolean }) {
  const { steps, active, allDone } = progressState(status, delivery);

  return (
    <div style={{ display: 'flex', alignItems: 'flex-start' }}>
      {steps.map((s, i) => {
        const done = allDone || i < active;
        const current = !allDone && i === active;
        // Segment into step i is black once step i-1 is complete (i <= active);
        // segment out of step i is black once step i itself is complete (i < active).
        const leftBlack = allDone || i <= active;
        const rightBlack = allDone || i < active;
        const dot = done
          ? { background: BLACK, border: 'none' }
          : current
            ? { background: 'white', border: `2px solid ${BLACK}` }
            : { background: 'white', border: `1px solid ${GREY}` };
        return (
          <div key={s.label} style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div style={{ position: 'relative', width: '100%', height: 18, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {i > 0 && <span aria-hidden="true" style={{ position: 'absolute', left: 0, right: '50%', top: '50%', height: 2, transform: 'translateY(-50%)', background: leftBlack ? BLACK : GREY }} />}
              {i < steps.length - 1 && <span aria-hidden="true" style={{ position: 'absolute', left: '50%', right: 0, top: '50%', height: 2, transform: 'translateY(-50%)', background: rightBlack ? BLACK : GREY }} />}
              <span aria-hidden="true" style={{ position: 'relative', zIndex: 1, width: 18, height: 18, borderRadius: 999, boxSizing: 'border-box', ...dot }} />
            </div>
            <span style={{ fontSize: 11, lineHeight: 1.2, marginTop: 6, textAlign: 'center', fontWeight: current ? 700 : 400, color: done || current ? 'var(--text-primary)' : 'var(--text-muted)' }}>
              {s.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** The same bar, compact and label-free (6px dots), for a My orders row. Cancelled shows nothing. */
export function OrderStageDots({ status, delivery }: { status: string; delivery: boolean }) {
  if (status === 'CANCELLED') return null;
  const { steps, active, allDone } = progressState(status, delivery);
  return (
    <div style={{ display: 'flex', alignItems: 'center' }}>
      {steps.map((s, i) => {
        const reached = allDone || i <= active;
        return (
          <div key={s.label} style={{ display: 'flex', alignItems: 'center', flex: i === 0 ? '0 0 auto' : 1 }}>
            {i > 0 && <span aria-hidden="true" style={{ flex: 1, height: 2, background: reached ? BLACK : GREY }} />}
            <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: 999, flexShrink: 0, background: reached ? BLACK : GREY }} />
          </div>
        );
      })}
    </div>
  );
}

/** A calm red notice shown instead of a progress bar for a cancelled order. */
export function CancelledNotice() {
  return (
    <div style={{ background: '#FEE2E2', color: '#B91C1C', borderRadius: 'var(--card-radius)', padding: '12px 14px', fontSize: 13, fontWeight: 600 }}>
      This order was cancelled
    </div>
  );
}
