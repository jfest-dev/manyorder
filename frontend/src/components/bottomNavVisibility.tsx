import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

/**
 * Lets a full-screen overlay (e.g. the "Write more" editor) hide the phone bottom
 * bar while it is open, so its own buttons never collide with the bar. Any number
 * of overlays can register; the bar is hidden while at least one is mounted.
 */
interface Api { count: number; register: () => () => void; }

const Ctx = createContext<Api>({ count: 0, register: () => () => {} });

export function BottomNavVisibilityProvider({ children }: { children: ReactNode }) {
  const [count, setCount] = useState(0);
  const register = useCallback(() => {
    setCount((c) => c + 1);
    return () => setCount((c) => Math.max(0, c - 1));
  }, []);
  return <Ctx.Provider value={{ count, register }}>{children}</Ctx.Provider>;
}

/** Hide the bottom bar for as long as the calling component is mounted. */
export function useHideBottomNavWhileMounted(active = true) {
  const { register } = useContext(Ctx);
  useEffect(() => {
    if (!active) return;
    return register();
  }, [active, register]);
}

/** True when any full-screen overlay has asked the bar to stay hidden. */
export function useBottomNavForcedHidden() {
  return useContext(Ctx).count > 0;
}
