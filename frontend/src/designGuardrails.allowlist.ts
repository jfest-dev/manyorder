// Legitimate, permanent exceptions to the design token guard (see designGuardrails.test.ts).
// Each entry pins one deviation by file suffix and a substring of the flagged line, with a
// one line reason. These are NOT the later full guideline sweep (that goes in the test's
// BASELINE); these are values the guideline itself allows: flags, controls overlaying a
// photo or colour band, the shop picture whose radius scales with its size, and the phone
// sized preview frames.

export interface GuardException {
  category: 'radius' | 'shadow' | 'grey';
  file: string; // path suffix under src, e.g. components/CountryFlag.tsx
  match: string; // a substring of the flagged line that pins it
  reason: string;
}

export const ALLOWLIST: GuardException[] = [
  // Radius: surfaces the guideline does not cover, or where the radius is meant to vary.
  { category: 'radius', file: 'components/CountryFlag.tsx', match: 'borderRadius: 2', reason: 'Flag image corner, not a card or field surface' },
  { category: 'radius', file: 'components/PreviewPhone.tsx', match: "borderRadius: '24px'", reason: 'Simulated phone device frame bezel, not a card or sheet' },
  { category: 'radius', file: 'components/StorePreview.tsx', match: 'borderRadius: 28', reason: 'Phone sized store preview frame' },
  { category: 'radius', file: 'components/ProductPagePreview.tsx', match: 'borderRadius: 28', reason: 'Phone sized product page preview frame' },
  { category: 'radius', file: 'components/ShopPicture.tsx', match: 'borderRadius: `${radius}px`', reason: 'Shop picture radius scales with its size, per the guideline shop picture rule' },
  { category: 'radius', file: 'components/Skeleton.tsx', match: 'borderRadius: radius', reason: 'Skeleton block radius is a prop, callers pass guideline values' },
  { category: 'radius', file: 'components/admin/AdminAnalytics.tsx', match: "borderRadius: '2px 2px 0 0'", reason: 'Analytics chart bar top corners, a data visualisation not a surface' },
  { category: 'radius', file: 'components/admin/AdminAnalytics.tsx', match: 'borderRadius: 4, overflow', reason: 'Analytics progress bar track, a data visualisation not a surface' },
  { category: 'radius', file: 'components/DatePicker.tsx', match: "width: 20, height: 20, padding: 0, border: 'none', borderRadius: 'var(--radius-field)'", reason: 'Clear date icon button, transparent with no fill or border so the radius never shows' },

  // Shadow: a hairline on an image, focus and autofill helpers, and controls that float over
  // a photo or the shop colour band and so need a shadow to read on any background.
  { category: 'shadow', file: 'components/CountryFlag.tsx', match: '0 0 0 1px rgba(0,0,0,0.08)', reason: 'Hairline ring on a flag image so it reads on white' },
  { category: 'shadow', file: 'index.css', match: '0 0 0 3px var(--bg-card-subtle)', reason: 'Checkbox focus ring, a focus indicator not elevation' },
  { category: 'shadow', file: 'index.css', match: '0 0 0 1000px var(--bg-card) inset', reason: 'Repaints autofilled fields white, a browser autofill workaround' },
  { category: 'shadow', file: 'components/storefront/StorefrontView.tsx', match: "boxShadow: '0 1px 4px rgba(0,0,0,0.25)', fontSize", reason: 'Add control floating over a product photo, needs a shadow to read on any image' },
  { category: 'shadow', file: 'components/storefront/StorefrontView.tsx', match: "boxShadow: '0 1px 4px rgba(0, 0, 0, 0.15)'", reason: 'Share button over the shop colour band, needs a shadow to read on any colour' },
  { category: 'shadow', file: 'components/storefront/StorefrontView.tsx', match: "borderRadius: '999px', boxShadow: '0 1px 4px rgba(0,0,0,0.25)'", reason: 'Quantity stepper floating over a product photo' },
];
