// Shared vitest setup. jsdom is missing a few DOM methods that Radix UI relies on
// (pointer capture + scrollIntoView), so dropdowns like the product Select can be
// opened and chosen in tests the way they are in a real browser.
if (typeof window !== 'undefined') {
  const proto = window.HTMLElement.prototype as any;
  if (!proto.hasPointerCapture) proto.hasPointerCapture = () => false;
  if (!proto.setPointerCapture) proto.setPointerCapture = () => {};
  if (!proto.releasePointerCapture) proto.releasePointerCapture = () => {};
  if (!proto.scrollIntoView) proto.scrollIntoView = () => {};
}
