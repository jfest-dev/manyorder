import {
  useCallback, useId, useLayoutEffect, useRef, useState, type CSSProperties,
} from 'react';
import { Maximize2 } from 'lucide-react';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useHideBottomNavWhileMounted } from './bottomNavVisibility';

interface Props {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** The server-enforced limit. When set, a character counter is shown. */
  maxLength?: number;
  /** Starting height, in text rows (default 4). */
  minRows?: number;
  /** Growth cap, in rows; past this the field scrolls (default 10). */
  maxRows?: number;
  disabled?: boolean;
  ariaLabel?: string;
  /** Optional field label rendered above the box (matches the Field look). */
  label?: string;
  required?: boolean;
  /** Optional helper text under the box. */
  helperText?: string;
  /** On phones, offer a "Write more" link that opens a full-screen editor. */
  writeMore?: boolean;
  /** Heading for the full-screen editor. */
  editorTitle?: string;
  style?: CSSProperties;
  id?: string;
}

const LINE_HEIGHT = 1.5;
const PAD_Y = 10; // top+bottom padding contribution per side

function fieldStyle(fontSize: number): CSSProperties {
  return {
    width: '100%', boxSizing: 'border-box', padding: `${PAD_Y}px 14px`,
    borderRadius: 'var(--radius-field)', border: '1px solid var(--border-strong)',
    background: 'var(--bg-card)', color: 'var(--text-primary)',
    fontSize, lineHeight: LINE_HEIGHT, fontFamily: 'inherit', outline: 'none',
    resize: 'none', display: 'block',
  };
}

/** The counter, red once the limit is reached. */
function Counter({ len, max }: { len: number; max: number }) {
  return (
    <p className="text-xs" style={{
      margin: '4px 0 0', textAlign: 'right',
      color: len >= max ? '#B91C1C' : 'var(--text-muted)',
    }}>
      {len} / {max}
    </p>
  );
}

/**
 * Shared auto-growing text field for the merchant screens. Starts at a few rows
 * and grows with the text up to a cap (no fixed height, no tiny inner scroll),
 * uses 16px text on phones so iOS never zooms, scrolls itself above the keyboard
 * on focus, and — when asked — offers a full-screen editor for long writing.
 */
export function AutoTextarea({
  value, onChange, placeholder, maxLength, minRows = 4, maxRows = 10,
  disabled, ariaLabel, label, required, helperText, writeMore, editorTitle, style, id,
}: Props) {
  const isDesktop = useMediaQuery('(min-width: 768px)');
  const fontSize = isDesktop ? 14 : 16; // 16px avoids the iOS focus-zoom; desktop keeps its size
  const ref = useRef<HTMLTextAreaElement>(null);
  const [focused, setFocused] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const autoId = useId();
  const fieldId = id ?? autoId;

  const lineHeightPx = Math.round(fontSize * LINE_HEIGHT);
  const minH = minRows * lineHeightPx + PAD_Y * 2;
  const maxH = maxRows * lineHeightPx + PAD_Y * 2;

  const resize = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    const next = Math.min(Math.max(el.scrollHeight, minH), maxH);
    el.style.height = `${next}px`;
    el.style.overflowY = el.scrollHeight > maxH ? 'auto' : 'hidden';
  }, [minH, maxH]);

  useLayoutEffect(resize, [value, resize, isDesktop]);

  const onFocus = () => {
    setFocused(true);
    // Lift the field above the on-screen keyboard without yanking the page.
    if (!isDesktop) {
      window.setTimeout(() => ref.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 250);
    }
  };

  const border = focused ? '1px solid var(--primary-solid)' : '1px solid var(--border-strong)';

  return (
    <div style={style}>
      {label && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '8px' }}>
          <label htmlFor={fieldId} className="text-xs" style={{ color: 'var(--text-secondary)' }}>{label}</label>
          {required && <span className="text-xs" style={{ color: 'var(--text-muted)' }}>*</span>}
        </div>
      )}
      <textarea
        id={fieldId}
        ref={ref}
        value={value}
        onChange={(e) => onChange(maxLength != null ? e.target.value.slice(0, maxLength) : e.target.value)}
        onFocus={onFocus}
        onBlur={() => setFocused(false)}
        placeholder={placeholder}
        disabled={disabled}
        maxLength={maxLength}
        aria-label={ariaLabel}
        rows={minRows}
        style={{ ...fieldStyle(fontSize), border, minHeight: minH }}
      />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
        {writeMore && !isDesktop ? (
          <button
            type="button"
            onClick={() => setEditorOpen(true)}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: '4px', background: 'none', border: 'none',
              padding: '4px 0', cursor: 'pointer', color: 'var(--text-secondary)',
              fontSize: '13px', fontWeight: 600, textDecoration: 'underline',
            }}
          >
            <Maximize2 size={13} /> Write more
          </button>
        ) : <span />}
        {maxLength != null ? <Counter len={value.length} max={maxLength} /> : <span />}
      </div>
      {helperText && (
        <p className="text-xs" style={{ color: 'var(--text-muted)', margin: '2px 0 0' }}>{helperText}</p>
      )}

      {editorOpen && (
        <FullScreenEditor
          title={editorTitle ?? ariaLabel ?? 'Edit text'}
          value={value}
          onChange={onChange}
          maxLength={maxLength}
          placeholder={placeholder}
          onDone={() => setEditorOpen(false)}
        />
      )}
    </div>
  );
}

/** A full-screen editor for long text on phones, with a big box and a Done button. */
function FullScreenEditor({ title, value, onChange, maxLength, placeholder, onDone }: {
  title: string; value: string; onChange: (v: string) => void;
  maxLength?: number; placeholder?: string; onDone: () => void;
}) {
  useHideBottomNavWhileMounted();
  const ref = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => { ref.current?.focus(); }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      style={{
        position: 'fixed', inset: 0, zIndex: 1100, background: 'var(--bg-card)',
        display: 'flex', flexDirection: 'column',
        paddingTop: 'env(safe-area-inset-top)',
      }}
    >
      <div style={{
        display: 'flex', alignItems: 'center', gap: '12px', padding: '14px 16px',
        borderBottom: '1px solid var(--border-subtle)',
      }}>
        <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 600, flex: 1, minWidth: 0 }}>{title}</h3>
        <button
          type="button"
          onClick={onDone}
          style={{
            height: '36px', padding: '0 18px', borderRadius: 'var(--radius-field)',
            border: 'none', background: 'var(--primary-solid)', color: 'white',
            fontSize: '14px', fontWeight: 600, cursor: 'pointer',
          }}
        >
          Done
        </button>
      </div>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', padding: '16px', minHeight: 0 }}>
        <textarea
          ref={ref}
          value={value}
          onChange={(e) => onChange(maxLength != null ? e.target.value.slice(0, maxLength) : e.target.value)}
          placeholder={placeholder}
          maxLength={maxLength}
          aria-label={title}
          style={{
            flex: 1, width: '100%', boxSizing: 'border-box', resize: 'none', padding: '12px 14px',
            borderRadius: 'var(--radius-field)', border: '1px solid var(--border-strong)',
            background: 'var(--bg-card)', color: 'var(--text-primary)',
            fontSize: '16px', lineHeight: LINE_HEIGHT, fontFamily: 'inherit', outline: 'none',
          }}
        />
        {maxLength != null && (
          <div style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
            <Counter len={value.length} max={maxLength} />
          </div>
        )}
      </div>
    </div>
  );
}
