import { useState } from 'react';
import { Search } from 'lucide-react';

interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** Accessible name for the search box (also used when no separate placeholder). */
  ariaLabel: string;
  placeholder?: string;
  /** Sizing/layout for the wrapper (flex, maxWidth, minWidth). The field fills it. */
  style?: React.CSSProperties;
  disabled?: boolean;
  autoFocus?: boolean;
}

/** The one search box used by every list, merchant and admin. Follows the guideline
 *  field rules: 40px tall, 8px radius, a 1px line that turns black on focus, and 16px
 *  text on phones (via the shared .text-small rule, which is 13px on merchant screens,
 *  14px in the admin console, and 16px under 767px so iOS Safari never zooms on focus).
 *  Appearance only — typing, the accessible name and the placeholder are unchanged. */
export function SearchField({ value, onChange, ariaLabel, placeholder, style, disabled, autoFocus }: SearchFieldProps) {
  const [focused, setFocused] = useState(false);
  return (
    <div style={{ position: 'relative', ...style }}>
      <Search
        size={16}
        aria-hidden="true"
        style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', pointerEvents: 'none' }}
      />
      <input
        type="search"
        inputMode="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        disabled={disabled}
        autoFocus={autoFocus}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        className="mo-search-field text-small"
        style={{
          width: '100%',
          height: 40,
          paddingLeft: 36,
          paddingRight: 12,
          borderRadius: 'var(--radius-field)',
          border: focused ? '1px solid var(--primary-solid)' : '1px solid var(--border-strong)',
          background: 'var(--bg-card)',
          color: 'var(--text-primary)',
          fontFamily: 'inherit',
          outline: 'none',
          transition: 'border-color 0.15s ease',
        }}
      />
    </div>
  );
}
