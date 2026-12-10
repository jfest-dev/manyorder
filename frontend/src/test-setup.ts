// Shared vitest setup. jsdom is missing a few DOM methods that Radix UI relies on
// (pointer capture + scrollIntoView), so dropdowns like the product Select can be
// opened and chosen in tests the way they are in a real browser.
if (typeof window !== 'undefined') {
  const proto = window.HTMLElement.prototype as any;
  if (!proto.hasPointerCapture) proto.hasPointerCapture = () => false;
  if (!proto.setPointerCapture) proto.setPointerCapture = () => {};
  if (!proto.releasePointerCapture) proto.releasePointerCapture = () => {};
  if (!proto.scrollIntoView) proto.scrollIntoView = () => {};

  // jsdom has no ResizeObserver; Radix (e.g. a Checkbox inside a form) measures with
  // it. A no-op observer is enough for tests, where nothing resizes.
  if (typeof (window as any).ResizeObserver === 'undefined') {
    (window as any).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    (globalThis as any).ResizeObserver = (window as any).ResizeObserver;
  }

  // jsdom has no matchMedia; default to the desktop breakpoint so components using
  // useMediaQuery render. Tests that need a phone call mockMatchMedia(true).
  if (!window.matchMedia) {
    window.matchMedia = ((query: string) => ({
      matches: /min-width/.test(query),
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  }
}
