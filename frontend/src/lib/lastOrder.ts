/**
 * Remembers a customer's recent checkouts per store, so the shop can show an
 * order strip and a "My orders" list. A customer may have several orders on the
 * go, so we keep up to 5 per store, newest first. An unfinished order stays until
 * it is finished (with a 60 day safety limit for orders the merchant never
 * completed); a finished order stays only 24 hours after it was first seen done.
 *
 * One record per checkout: the tracking token, the order numbers, when it was
 * saved, and whether its strip has been hidden (hiding keeps the order in the
 * list, it only removes the strip). Saving a token that already exists replaces
 * it. Everything lives in localStorage so it survives a reload but never leaves
 * the device, every access is wrapped in try/catch so storage trouble can never
 * break the shop, and the token is data we store and read, never something we
 * log.
 */
export interface SavedOrder {
  token: string;
  orderNumbers: number[];
  savedAt: number;
  /** When true the shop strip is hidden for this order; it still shows in My orders. */
  dismissed?: boolean;
  /** When the order was first seen finished (delivered, completed or cancelled). */
  finishedAt?: number;
}

const MAX = 5;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Safety limit: an unfinished order the merchant never completed is dropped 60
 *  days after it was saved, so stale records cannot pile up forever. */
const UNFINISHED_SAFETY_LIMIT_MS = 60 * DAY_MS;

/**
 * An unfinished record is kept until it is finished, with the 60 day safety
 * limit from savedAt as a backstop. Once it has been seen finished it is kept
 * only 24 hours from finishedAt, so finished orders leave sooner. Old records
 * without finishedAt follow the unfinished rule.
 */
function isKept(r: SavedOrder, now: number): boolean {
  if (typeof r.finishedAt === 'number') return now - r.finishedAt <= DAY_MS;
  return now - r.savedAt <= UNFINISHED_SAFETY_LIMIT_MS;
}

const keyFor = (slug: string) => `mo_orders_${slug}`;
const legacyKeyFor = (slug: string) => `mo_last_order_${slug}`;

function isValid(r: unknown): r is SavedOrder {
  if (!r || typeof r !== 'object') return false;
  const o = r as Record<string, unknown>;
  return typeof o.token === 'string'
    && Array.isArray(o.orderNumbers)
    && (o.orderNumbers as unknown[]).every((n) => typeof n === 'number')
    && typeof o.savedAt === 'number';
}

/** Keep only the known fields (and dismissed / finishedAt when set), dropping anything stray. */
function sanitize(r: SavedOrder): SavedOrder {
  return {
    token: r.token,
    orderNumbers: r.orderNumbers,
    savedAt: r.savedAt,
    ...(r.dismissed ? { dismissed: true as const } : {}),
    ...(typeof r.finishedAt === 'number' ? { finishedAt: r.finishedAt } : {}),
  };
}

function write(slug: string, list: SavedOrder[]): void {
  try {
    localStorage.setItem(keyFor(slug), JSON.stringify(list));
  } catch {
    /* storage unavailable: remembering orders is a convenience, never a blocker */
  }
}

/**
 * Read the list for a store: migrate the old single-order key once, drop
 * malformed and expired records, newest first, capped at 5. Pure read (callers
 * persist the cleaned result when they want to).
 */
function readClean(slug: string, now: number): SavedOrder[] {
  let list: SavedOrder[] = [];
  try {
    const raw = localStorage.getItem(keyFor(slug));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed.filter(isValid).map(sanitize);
    }
  } catch {
    list = [];
  }
  // Migrate the old mo_last_order_<slug> single record into the list once, then remove it.
  try {
    const legacyRaw = localStorage.getItem(legacyKeyFor(slug));
    if (legacyRaw !== null) {
      try {
        const legacy = JSON.parse(legacyRaw);
        if (isValid(legacy) && !list.some((r) => r.token === legacy.token)) list.push(sanitize(legacy));
      } catch {
        /* ignore a malformed legacy record */
      }
      try { localStorage.removeItem(legacyKeyFor(slug)); } catch { /* ignore */ }
    }
  } catch {
    /* ignore */
  }
  return list
    .filter((r) => isKept(r, now))
    .sort((a, b) => b.savedAt - a.savedAt)
    .slice(0, MAX);
}

/** Save (or replace by token) the latest order for a store, newest first, capped at 5. */
export function saveOrder(slug: string, token: string, orderNumbers: number[], now: number = Date.now()): void {
  if (!slug || !token) return;
  const list = readClean(slug, now).filter((r) => r.token !== token);
  list.unshift({ token, orderNumbers, savedAt: now });
  write(slug, list.slice(0, MAX));
}

/** The valid, unexpired orders for a store, newest first; also persists the cleanup and migration. */
export function loadOrders(slug: string, now: number = Date.now()): SavedOrder[] {
  if (!slug) return [];
  const cleaned = readClean(slug, now);
  write(slug, cleaned);
  return cleaned;
}

/** Hide the shop strip for one order (keeps the order in My orders). */
export function hideOrderStrip(slug: string, token: string, now: number = Date.now()): void {
  if (!slug || !token) return;
  const list = readClean(slug, now).map((r) => (r.token === token ? { ...r, dismissed: true } : r));
  write(slug, list);
}

/**
 * Record, once, when an order was first seen finished. Later calls do not move
 * finishedAt, so the 24 hour countdown starts from the first sighting.
 */
export function markOrderFinished(slug: string, token: string, now: number = Date.now()): void {
  if (!slug || !token) return;
  const list = readClean(slug, now).map((r) => (
    r.token === token && typeof r.finishedAt !== 'number' ? { ...r, finishedAt: now } : r
  ));
  write(slug, list);
}
