import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

/**
 * Lets a full-screen overlay (e.g. the "Write more" editor) hide the phone bottom
 * bar while it is open, so its own buttons never collide with the bar. Any number
 * of overlays can register; the bar is hidden while at least one is mounted.
 *
 * It also tracks whether the bottom bar is currently on screen (`barVisible`), set
 * by the bar itself, so a toast can lift above it only when it is actually there.
 */
interface Api {
  count: number;
  register: () => () => void;
  barVisible: boolean;
  setBarVisible: (v: boolean) => void;
}

const Ctx = createContext<Api>({ count: 0, register: () => () => {}, barVisible: false, setBarVisible: () => {} });

export function BottomNavVisibilityProvider({ children }: { children: ReactNode }) {
  const [count, setCount] = useState(0);
  const [barVisible, setBarVisible] = useState(false);
  const register = useCallback(() => {
    setCount((c) => c + 1);
    return () => setCount((c) => Math.max(0, c - 1));
  }, []);
  const value = useMemo<Api>(() => ({ count, register, barVisible, setBarVisible }), [count, register, barVisible]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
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

/** True while the phone bottom bar is actually on screen. */
export function useBottomBarVisible() {
  return useContext(Ctx).barVisible;
}

/** The bottom bar reports its own on-screen state here (true while shown). */
export function useReportBottomBarVisible(visible: boolean) {
  const { setBarVisible } = useContext(Ctx);
  useEffect(() => {
    setBarVisible(visible);
    return () => setBarVisible(false);
  }, [visible, setBarVisible]);
}
