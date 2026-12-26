// Store-link (slug) rules shared by the create and rename paths.
//
// The maximum mirrors the backend SlugService.MAX_LENGTH
// (backend/src/main/java/com/manyorder/api/domain/merchant/SlugService.java).
// The server's format rule forbids a leading, trailing or doubled hyphen, so we
// trim the ends on submit before sending, to avoid a confusing rejection.
export const STORE_SLUG_MAX_LENGTH = 50;

/**
 * Tidy an already-slugified value for submission: drop any leading or trailing
 * hyphen (so "my-" typed mid-edit is only trimmed on submit, never while typing)
 * and cap the length at the server maximum, trimming again in case the cap lands
 * on a hyphen. Returns an empty string when nothing usable remains.
 */
export function finalizeSlug(slug: string): string {
  return slug
    .replace(/^-+/, '')
    .replace(/-+$/, '')
    .slice(0, STORE_SLUG_MAX_LENGTH)
    .replace(/-+$/, '');
}
