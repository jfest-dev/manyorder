/**
 * Small inline SVG country flags for the phone field. SVG (not emoji) so they
 * render the same on every platform, including Windows where flag emoji do not
 * display. Kept tiny and recognisable.
 */
export function CountryFlag({ iso, size = 20 }: { iso: string; size?: number }) {
  const w = size;
  const h = Math.round((size * 2) / 3);
  const common = {
    width: w, height: h, viewBox: '0 0 24 16',
    style: { borderRadius: 2, display: 'block', flexShrink: 0, boxShadow: '0 0 0 1px rgba(0,0,0,0.08)' },
    role: 'img' as const,
  };
  if (iso === 'sg') {
    return (
      <svg {...common} aria-label="Singapore">
        <rect width="24" height="8" fill="#ED2939" />
        <rect y="8" width="24" height="8" fill="#fff" />
        {/* Crescent: white disc carved by a red disc. */}
        <circle cx="5" cy="4" r="2.7" fill="#fff" />
        <circle cx="6.5" cy="4" r="2.2" fill="#ED2939" />
        {/* Five stars (small discs at this size). */}
        <g fill="#fff">
          <circle cx="8.4" cy="2.2" r="0.5" />
          <circle cx="10.2" cy="3.4" r="0.5" />
          <circle cx="9.5" cy="5.4" r="0.5" />
          <circle cx="7.3" cy="5.4" r="0.5" />
          <circle cx="6.6" cy="3.4" r="0.5" />
        </g>
      </svg>
    );
  }
  if (iso === 'id') {
    return (
      <svg {...common} aria-label="Indonesia">
        <rect width="24" height="8" fill="#CE1126" />
        <rect y="8" width="24" height="8" fill="#fff" />
      </svg>
    );
  }
  // Unknown: a neutral placeholder square.
  return (
    <svg {...common} aria-label="">
      <rect width="24" height="16" fill="var(--bg-card-subtle)" />
    </svg>
  );
}
