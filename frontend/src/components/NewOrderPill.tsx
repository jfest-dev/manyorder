/**
 * The one "new orders" pill used both on the Orders list (new orders that arrived
 * while scrolled down) and as the global heads-up notice on other merchant screens.
 * Black fill, white 13px bold, fully rounded, 40px high, with a short fade in that is
 * disabled under reduced motion (see .mo-new-order-pill in index.css). Its wrapper
 * owns positioning; this owns the look.
 */
export function NewOrderPill({ label, onClick, ariaLabel }: {
  label: string;
  onClick: () => void;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      className="mo-new-order-pill"
      onClick={onClick}
      aria-label={ariaLabel ?? label}
      // The wrappers set pointer-events: none so clicks fall through their empty area;
      // the pill itself must stay clickable, kept here so it holds even where the class
      // stylesheet is not applied.
      style={{ pointerEvents: 'auto' }}
    >
      {label}
    </button>
  );
}
