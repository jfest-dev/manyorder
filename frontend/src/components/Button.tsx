import { useState, type CSSProperties, type ReactNode } from 'react';

/** Design-guideline button. Four variants, two sizes. Icon and label are always
 *  centred with an 8px gap; the label never wraps or is cut (the button grows).
 *  On phones every button is at least 44px tall (see `.mo-btn` in index.css).
 *  Keyboard focus shows the shared outline (see `:focus-visible` in index.css). */

type Variant = 'primary' | 'secondary' | 'destructive' | 'plain' | 'ghost';
type Size = 'medium' | 'small';

interface ButtonProps {
  children: ReactNode;
  variant?: Variant;
  size?: Size;
  onClick?: () => void;
  fullWidth?: boolean;
  disabled?: boolean;
  type?: 'button' | 'submit' | 'reset';
  title?: string;
  'aria-label'?: string;
  'aria-expanded'?: boolean;
}

export function Button({
  children,
  variant = 'primary',
  size = 'medium',
  onClick,
  fullWidth,
  disabled,
  type = 'button',
  title,
  'aria-label': ariaLabel,
  'aria-expanded': ariaExpanded,
}: ButtonProps) {
  const [hover, setHover] = useState(false);
  // 'ghost' is kept as an alias for 'plain' so existing callers don't break.
  const v: Exclude<Variant, 'ghost'> = variant === 'ghost' ? 'plain' : variant;

  const dims: CSSProperties = size === 'small'
    ? { height: '32px', padding: '0 12px', fontSize: '12px' }
    : { height: '36px', padding: '0 14px', fontSize: '13px' };

  const base: CSSProperties = {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
    ...dims,
    fontWeight: 600, fontFamily: 'inherit', whiteSpace: 'nowrap',
    borderRadius: 'var(--radius-field)', border: '1px solid transparent',
    width: fullWidth ? '100%' : 'auto',
    cursor: disabled ? 'not-allowed' : 'pointer',
    transition: 'background 0.15s ease',
  };

  let skin: CSSProperties;
  if (disabled) {
    // Exact greys, no opacity. Only the three neutral greys are used.
    if (v === 'secondary') {
      skin = { background: 'var(--bg-card-subtle)', color: 'var(--text-secondary)', border: '1px solid var(--border-strong)' };
    } else if (v === 'plain') {
      skin = { background: 'transparent', color: 'var(--text-secondary)' };
    } else {
      // primary + destructive
      skin = { background: 'var(--border-strong)', color: 'var(--text-secondary)' };
    }
  } else if (v === 'primary') {
    skin = { background: hover ? 'var(--primary-solid-hover)' : 'var(--primary-solid)', color: 'var(--text-on-dark)' };
  } else if (v === 'secondary') {
    skin = { background: hover ? 'var(--bg-card-subtle)' : 'var(--bg-card)', color: 'var(--text-primary)', border: '1px solid var(--border-strong)' };
  } else if (v === 'destructive') {
    skin = { background: hover ? '#B91C1C' : 'var(--error-color)', color: 'var(--text-on-dark)' };
  } else {
    // plain
    skin = { background: hover ? 'var(--bg-card-subtle)' : 'transparent', color: 'var(--text-primary)' };
  }

  return (
    <button
      type={type}
      className="mo-btn"
      disabled={disabled}
      title={title}
      aria-label={ariaLabel}
      aria-expanded={ariaExpanded}
      onClick={disabled ? undefined : onClick}
      onMouseEnter={() => { if (!disabled) setHover(true); }}
      onMouseLeave={() => setHover(false)}
      style={{ ...base, ...skin }}
    >
      {children}
    </button>
  );
}
