// After a deploy the old hashed chunks are gone, so a tab opened before the deploy
// fails to import a lazy screen and would otherwise show the error screen (or, with
// no boundary, a blank page). Reloading the tab once fetches the new index.html and
// the new chunk names, which fixes it. We guard the reload with a timestamp so a
// chunk that is genuinely broken (not just renamed) can never loop the page.

const RELOAD_KEY = 'mo_chunk_reload_at';
/** Never auto-reload more than once in this window, so a real failure shows the error screen. */
export const CHUNK_RELOAD_WINDOW_MS = 60_000;

// The browser messages for a dynamic import that could not be fetched or parsed.
// Matched case-insensitively as substrings, since the exact wording varies by engine.
const CHUNK_ERROR_PATTERNS = [
  'failed to fetch dynamically imported module',
  'importing a module script failed',
  'error loading dynamically imported module',
];

/** True when the error is a failed dynamic-import (a stale chunk after a deploy). */
export function isChunkLoadError(error: unknown): boolean {
  const message = error instanceof Error ? error.message
    : typeof error === 'string' ? error
    : typeof (error as { message?: unknown })?.message === 'string' ? (error as { message: string }).message
    : '';
  if (!message) return false;
  const lower = message.toLowerCase();
  return CHUNK_ERROR_PATTERNS.some((p) => lower.includes(p));
}

/**
 * Reload the page once to recover from a stale chunk, unless we already reloaded
 * within CHUNK_RELOAD_WINDOW_MS (in which case the chunk is really broken and the
 * caller should show the error screen). Returns true when it triggered a reload,
 * false when it declined. All storage access is wrapped so a blocked sessionStorage
 * never throws.
 */
export function reloadOnceForChunkError(reload: () => void = () => window.location.reload()): boolean {
  const now = Date.now();
  let last = 0;
  try {
    const raw = sessionStorage.getItem(RELOAD_KEY);
    last = raw ? Number(raw) : 0;
  } catch { /* storage unavailable: treat as no prior reload */ }
  if (last && now - last < CHUNK_RELOAD_WINDOW_MS) return false; // already reloaded recently
  try { sessionStorage.setItem(RELOAD_KEY, String(now)); } catch { /* ignore */ }
  reload();
  return true;
}
