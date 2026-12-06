/**
 * Initials for a store logo placeholder: the first letter of each of the first
 * two words (e.g. "Noodle House" -> "NH", "Latte" -> "L"). Returns "" for an
 * empty/whitespace name so callers can fall back to a neutral icon. This is the
 * single rule shared by every shop picture (see ShopPicture).
 */
export function storeInitials(name: string): string {
  return (name || '')
    .split(' ')
    .map((w) => w[0])
    .filter(Boolean)
    .join('')
    .toUpperCase()
    .slice(0, 2);
}
