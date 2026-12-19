/**
 * Remembers a customer's recent checkouts per store, so the shop can show an
 * order strip and a "My orders" list. A customer may have several orders on the
 * go, so we keep up to 5 per store, newest first, each for 7 days.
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
}

const MAX = 5;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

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

/** Keep only the known fields (and dismissed when set), dropping anything stray. */
function sanitize(r: SavedOrder): SavedOrder {
  return { token: r.token, orderNumbers: r.orderNumbers, savedAt: r.savedAt, ...(r.dismissed ? { dismissed: true as const } : {}) };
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
    .filter((r) => now - r.savedAt <= WEEK_MS)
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
