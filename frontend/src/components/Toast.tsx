import { Check } from 'lucide-react';
import { useBottomBarVisible } from './bottomNavVisibility';

/**
 * A brief success confirmation pill, fixed at the bottom-centre of the screen.
 * Its look lives in `.mo-toast` (index.css): black fill, white text, a green tick,
 * radius 16, content-width capped at min(360px, 100vw - 32). It sits 24px above the
 * bottom edge (plus the safe area), and lifts above the phone bottom bar only when
 * that bar is actually on screen. The caller owns the auto-dismiss timing.
 */
export function Toast({ message }: { message: string }) {
  const aboveBar = useBottomBarVisible();
  return (
    <div
      className="mo-toast"
      role="status"
      aria-live="polite"
      style={{
        bottom: aboveBar
          ? 'calc(56px + env(safe-area-inset-bottom) + 24px)'
          : 'calc(24px + env(safe-area-inset-bottom))',
      }}
    >
      <span className="mo-toast-tick" aria-hidden="true">
        <Check size={10} strokeWidth={3} />
      </span>
      <span>{message}</span>
    </div>
  );
}
