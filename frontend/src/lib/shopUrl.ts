/**
 * The URL to a shop's storefront, built from the host the app is currently served
 * from. So a shop you open or copy from inside the app points at the same place you
 * are: localhost in local dev, the staging host on staging, and manyorder.app in
 * production.
 *
 * This is only for links the app follows or copies (Preview store page, Copy store
 * link, the All-stores preview). Fixed metadata — the canonical tag, Open Graph /
 * Twitter tags and support emails — is intentionally NOT built from this and keeps
 * the production manyorder.app host.
 */
export function shopUrl(slug: string): string {
  const origin =
    typeof window !== 'undefined' && window.location && window.location.origin
      ? window.location.origin
      : 'https://manyorder.app';
  return `${origin}/${slug}`;
}
