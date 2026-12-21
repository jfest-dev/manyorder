import { useEffect, useState, type ReactNode } from 'react';
import { useBottomNavForcedHidden, useReportBottomBarVisible } from './bottomNavVisibility';

/**
 * Wraps the phone bottom bar with its visibility rules, shared by the merchant and
 * the admin shells: it hides while the keyboard is open, while a full-screen
 * overlay has asked it to stay hidden, or when the caller marks the current screen
 * hidden (e.g. a screen with its own full-width action buttons). It reports the
 * bar's real on-screen state so a toast lifts above it only when it is there.
 */
export function PhoneBottomBar({ hidden = false, children }: { hidden?: boolean; children: ReactNode }) {
  const forcedHidden = useBottomNavForcedHidden();
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const onResize = () => setKeyboardOpen(window.innerHeight - vv.height > 150);
    vv.addEventListener('resize', onResize);
    onResize();
    return () => vv.removeEventListener('resize', onResize);
  }, []);

  const visible = !(hidden || forcedHidden || keyboardOpen);
  useReportBottomBarVisible(visible);
  if (!visible) return null;
  return <>{children}</>;
}
