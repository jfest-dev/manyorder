import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Check } from 'lucide-react';
import { CountryFlag } from './CountryFlag';
import { useMediaQuery } from '../hooks/useMediaQuery';
import {
  PHONE_COUNTRIES, phoneCountryByCode, combinePhone, splitPhone, type PhoneCountry,
} from '../lib/storeFields';

interface PhoneFieldProps {
  /** The stored combined phone string (e.g. "+6591234567" or a legacy value). */
  value: string;
  onChange: (combined: string) => void;
  label?: string;
  helperText?: string;
}

/** One component draws the country everywhere: flag, name and dial code. */
function CountryLabel({ country }: { country: PhoneCountry }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
      <CountryFlag iso={country.iso} />
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{country.name}</span>
      <span style={{ color: 'var(--text-secondary)', flexShrink: 0 }}>{country.code}</span>
    </span>
  );
}

/**
 * The country-code picker: a button showing the current country (flag + name +
 * code) that opens the same rows as a full-width sheet on phones or a dropdown on
 * desktop, with the current one ticked. Both views draw each country with the one
 * CountryLabel above, so the closed field and the open list always match.
 */
function CountryCodeSelect({ value, onChange }: { value: string; onChange: (code: string) => void }) {
  const isDesktop = useMediaQuery('(min-width: 768px)');
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const openRef = useRef(open);
  openRef.current = open;
  const current = phoneCountryByCode(value);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (openRef.current && ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  const pick = (code: string) => { onChange(code); setOpen(false); };

  const rows = PHONE_COUNTRIES.map((c) => {
    const active = c.code === value;
    return (
      <button
        key={c.code}
        type="button"
        role="option"
        aria-selected={active}
        onClick={() => pick(c.code)}
        style={{
          width: '100%', display: 'flex', alignItems: 'center', gap: '10px', padding: '12px',
          border: 'none', borderRadius: 'var(--radius-field)', cursor: 'pointer', textAlign: 'left',
          background: active ? 'var(--bg-card-subtle)' : 'transparent', color: 'var(--text-primary)',
          fontSize: '15px', fontWeight: active ? 600 : 500,
        }}
      >
        <CountryLabel country={c} />
        {active && <Check size={16} color="var(--primary-solid)" style={{ marginLeft: 'auto', flexShrink: 0 }} />}
      </button>
    );
  });

  return (
    <div ref={ref} style={{ position: 'relative', flex: '0 1 auto', minWidth: 0, maxWidth: '62%' }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={current ? `Country ${current.name} ${current.code}` : 'Select country code'}
        className="mo-field"
        style={{
          width: '100%', height: '40px', minWidth: 0, display: 'flex', alignItems: 'center', gap: '8px',
          padding: '0 10px', border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-field)',
          background: 'var(--bg-card)', color: 'var(--text-primary)', fontFamily: 'inherit',
          cursor: 'pointer',
        }}
      >
        {current ? <CountryLabel country={current} /> : <span style={{ color: 'var(--text-muted)' }}>Code</span>}
        <ChevronDown size={16} style={{ color: 'var(--text-muted)', marginLeft: 'auto', flexShrink: 0 }} />
      </button>

      {open && (isDesktop ? (
        <div
          role="listbox"
          aria-label="Select country"
          style={{
            position: 'absolute', top: 'calc(100% + 6px)', left: 0, minWidth: '240px', zIndex: 1100,
            background: 'var(--bg-card)', border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-medium)',
            boxShadow: 'var(--shadow-overlay)', padding: '6px',
          }}
        >
          {rows}
        </div>
      ) : (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Select country"
          onClick={() => setOpen(false)}
          style={{
            position: 'fixed', inset: 0, zIndex: 1100, background: 'rgba(0,0,0,0.45)',
            display: 'flex', alignItems: 'flex-end',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%', background: 'var(--bg-card)', borderTopLeftRadius: '16px', borderTopRightRadius: '16px',
              borderTop: '1px solid var(--border-subtle)', boxShadow: 'var(--shadow-overlay)',
              padding: '8px 8px calc(8px + env(safe-area-inset-bottom))',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'center', padding: '6px 0 10px' }}>
              <span style={{ width: '36px', height: '4px', borderRadius: 'var(--radius-pill)', background: 'var(--border-strong)' }} />
            </div>
            <div role="listbox" aria-label="Select country">{rows}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * The one phone input used by Create Store, Store Settings and the account screen:
 * a country picker plus a number box. A stored phone that starts with +65/+62
 * splits into code + number; anything else shows unchanged in the number box with
 * no code selected. It only calls onChange on a real edit, so an untouched phone
 * is never rewritten on save.
 */
function deriveParts(value: string | null | undefined): { code: string; number: string } {
  const s = splitPhone(value);
  if (s.code === '' && s.number === '') return { code: '+65', number: '' };
  return s;
}

export function PhoneField({ value, onChange, label, helperText }: PhoneFieldProps) {
  const [code, setCode] = useState(() => deriveParts(value).code);
  const [number, setNumber] = useState(() => deriveParts(value).number);

  useEffect(() => {
    if (value !== combinePhone(code, number)) {
      const s = deriveParts(value);
      setCode(s.code);
      setNumber(s.number);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const emit = (nextCode: string, nextNumber: string) => {
    setCode(nextCode);
    setNumber(nextNumber);
    onChange(combinePhone(nextCode, nextNumber));
  };

  return (
    <div>
      {label && (
        <label className="text-xs" style={{ color: 'var(--text-secondary)', display: 'block', marginBottom: '8px' }}>{label}</label>
      )}
      {/* Flex with min-width:0 and no fixed widths, so the row never spills past
          the form edge on a narrow phone. */}
      <div style={{ display: 'flex', gap: '12px', minWidth: 0 }}>
        <CountryCodeSelect value={code} onChange={(c) => emit(c, number)} />
        <input
          type="tel"
          inputMode="tel"
          placeholder="8123 4567"
          value={number}
          aria-label="Phone number"
          autoComplete="tel"
          onChange={(e) => emit(code, e.target.value)}
          className="mo-field"
          style={{
            flex: '1 1 0', minWidth: 0, height: '40px', padding: '0 12px',
            border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-field)',
            background: 'var(--bg-card)', color: 'var(--text-primary)',
            fontFamily: 'inherit', outline: 'none',
          }}
        />
      </div>
      {helperText && (
        <p className="text-xs" style={{ color: 'var(--text-muted)', marginTop: '6px' }}>{helperText}</p>
      )}
    </div>
  );
}
