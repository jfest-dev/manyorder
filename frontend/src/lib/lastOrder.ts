/**
 * The shop's "track your order" strip remembers only the latest order placed in
 * the app checkout, per store, for 7 days. It lives in localStorage so it
 * survives a reload but never leaves the device. Every access is wrapped in
 * try/catch: storage can be full, disabled or blocked (private mode, embedded
 * webview), and a strip reminder must never break the shop. The tracking token
 * is data we store and read, never something we log.
 */
export interface SavedOrder {
  token: string;
  orderNumbers: number[];
  savedAt: number;
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const keyFor = (slug: string) => `mo_last_order_${slug}`;

/** Save (replacing) the latest order for a store. Silently does nothing if storage is unavailable. */
export function saveLastOrder(slug: string, token: string, orderNumbers: number[]): void {
  if (!slug || !token) return;
  try {
    const record: SavedOrder = { token, orderNumbers, savedAt: Date.now() };
    localStorage.setItem(keyFor(slug), JSON.stringify(record));
  } catch {
    /* storage unavailable: the strip is a convenience, never a blocker */
  }
}

/** Remove the saved order for a store (used by the strip's close button). */
export function clearLastOrder(slug: string): void {
  if (!slug) return;
  try {
    localStorage.removeItem(keyFor(slug));
  } catch {
    /* ignore */
  }
}

/**
 * The saved order for a store, but only when it is well-formed and within the
 * last 7 days. A missing, malformed or expired record returns null, and an
 * expired or malformed one is deleted so it never lingers.
 */
export function loadLastOrder(slug: string, now: number = Date.now()): SavedOrder | null {
  if (!slug) return null;
  try {
    const raw = localStorage.getItem(keyFor(slug));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedOrder>;
    const valid = parsed
      && typeof parsed.token === 'string'
      && Array.isArray(parsed.orderNumbers)
      && parsed.orderNumbers.every((n) => typeof n === 'number')
      && typeof parsed.savedAt === 'number';
    if (!valid) {
      clearLastOrder(slug);
      return null;
    }
    if (now - parsed.savedAt! > WEEK_MS) {
      clearLastOrder(slug);
      return null;
    }
    return { token: parsed.token!, orderNumbers: parsed.orderNumbers!, savedAt: parsed.savedAt! };
  } catch {
    return null;
  }
}
