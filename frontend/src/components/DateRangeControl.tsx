import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Calendar, ChevronDown, Check } from 'lucide-react';
import { DatePicker } from './DatePicker';
import { Button } from './Button';
import { useMediaQuery } from '../hooks/useMediaQuery';
import {
  type DateRangeValue, type RangePreset,
  STANDARD_PRESETS, RANGE_PRESET_LABEL, rangeDatesText, isCustomValid,
} from '../lib/dateRange';

/** Close on an outside click/tap or Escape, like the shared Dropdown. */
function useDismiss(open: boolean, onClose: () => void, ref: React.RefObject<HTMLElement>) {
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: Event) => {
      const target = e.target as Node | null;
      if (ref.current && target && ref.current.contains(target)) return;
      // The Start/End calendars are Radix Popover portals rendered at the document
      // body, outside this wrapper. A tap on a day must pick the date, not dismiss
      // the panel, so ignore any pointer event inside that calendar layer.
      if (target instanceof Element && target.closest('[data-radix-popper-content-wrapper]')) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('touchstart', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('touchstart', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose, ref]);
}

// The phone bottom sheet sits at z-index 1200; the Start/End calendars must float
// above it (and above the 1100 desktop panel), so they open on a higher layer.
const CALENDAR_Z = 1300;

interface Props {
  value: DateRangeValue;
  onChange: (v: DateRangeValue) => void;
  /** The presets to offer, in order. Defaults to the guideline seven; pass a list
   *  ending in 'all' to add All time on screens where it makes sense. */
  options?: RangePreset[];
  ariaLabel?: string;
  /** Override the grey date text under the preset name (e.g. the admin screens show
   *  the server's resolved window). When omitted it is computed from `value`. */
  datesText?: string;
  /** Today, for deterministic tests. */
  now?: Date;
}

/**
 * The one date-range control for every screen that filters by date, merchant and
 * admin, desktop and phone (design guideline "Date range"). A field-style trigger
 * shows a calendar icon, the preset name in 600 and the exact dates in grey; the
 * panel is the shared Dropdown style with the presets, and Custom reveals Start and
 * End date fields with an Apply button. Keyboard: arrow keys move between options,
 * Enter/Space picks, Escape closes; an outside click closes. On phones the panel is
 * a bottom sheet. The previous range stays until a custom range is valid and applied.
 */
export function DateRangeControl({
  value, onChange, options = STANDARD_PRESETS, ariaLabel = 'Date range', datesText, now,
}: Props) {
  const [open, setOpen] = useState(false);
  const [customEditing, setCustomEditing] = useState(false);
  const [draftFrom, setDraftFrom] = useState('');
  const [draftTo, setDraftTo] = useState('');
  const wrap = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const phone = useMediaQuery('(max-width: 767px)');

  const close = () => { setOpen(false); setCustomEditing(false); };
  useDismiss(open, close, wrap);

  const openPanel = () => {
    const editing = value.preset === 'custom';
    setCustomEditing(editing);
    setDraftFrom(editing ? value.from : '');
    setDraftTo(editing ? value.to : '');
    setOpen(true);
  };

  const pick = (preset: RangePreset) => {
    if (preset === 'custom') {
      setCustomEditing(true);
      setDraftFrom(value.preset === 'custom' ? value.from : '');
      setDraftTo(value.preset === 'custom' ? value.to : '');
      return; // reveal the fields; do not commit or close yet
    }
    onChange({ preset, from: '', to: '' });
    close();
  };

  const applyCustom = () => {
    if (!isCustomValid(draftFrom, draftTo)) return;
    onChange({ preset: 'custom', from: draftFrom, to: draftTo });
    close();
  };

  // Arrow-key roving focus across the option buttons (like the shared Dropdown).
  const onPanelKeyDown = (e: React.KeyboardEvent) => {
    const btns = optionRefs.current.filter(Boolean) as HTMLButtonElement[];
    if (btns.length === 0) return;
    const idx = btns.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      btns[idx < 0 ? 0 : (idx + 1) % btns.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      btns[idx <= 0 ? btns.length - 1 : idx - 1]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault(); btns[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault(); btns[btns.length - 1]?.focus();
    }
  };

  const triggerDates = datesText ?? rangeDatesText(value, now);

  const trigger = (
    <button
      type="button"
      aria-haspopup="true"
      aria-expanded={open}
      aria-label={ariaLabel}
      onClick={() => (open ? close() : openPanel())}
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 8, height: 40, padding: '0 12px',
        border: open ? '1px solid var(--primary-solid)' : '1px solid var(--border-strong)',
        borderRadius: 'var(--radius-field)', background: 'var(--bg-card)', cursor: 'pointer',
        fontFamily: 'inherit', fontSize: 14, fontWeight: 600, color: 'var(--text-primary)',
        outline: 'none',
        // Full width on phones (guideline); content width on desktop.
        width: phone ? '100%' : undefined, maxWidth: '100%',
      }}
    >
      <Calendar size={16} aria-hidden style={{ flexShrink: 0, color: 'var(--text-secondary)' }} />
      <span style={{ whiteSpace: 'nowrap' }}>{RANGE_PRESET_LABEL[value.preset]}</span>
      {triggerDates && (
        <span style={{ fontWeight: 400, fontSize: 13, color: 'var(--text-secondary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {triggerDates}
        </span>
      )}
      <ChevronDown size={16} aria-hidden style={{ flexShrink: 0, color: 'var(--text-muted)', marginLeft: 'auto', transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s ease' }} />
    </button>
  );

  const optionRow = (preset: RangePreset, i: number) => {
    const selected = value.preset === preset;
    return (
      <button
        key={preset}
        ref={(el) => { optionRefs.current[i] = el; }}
        type="button"
        role="menuitemradio"
        aria-checked={selected}
        onClick={() => pick(preset)}
        className="mo-daterange-option"
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
          width: '100%', height: phone ? 44 : 36, padding: '0 10px', border: 'none',
          borderRadius: 'var(--radius-field)', background: 'transparent', cursor: 'pointer',
          fontFamily: 'inherit', fontSize: phone ? 16 : 14, fontWeight: selected ? 600 : 400,
          color: 'var(--text-primary)', textAlign: 'left', outline: 'none',
        }}
      >
        <span>{RANGE_PRESET_LABEL[preset]}</span>
        {selected && <Check size={15} aria-hidden style={{ flexShrink: 0 }} />}
      </button>
    );
  };

  const panelBody = (
    <div onKeyDown={onPanelKeyDown} role="menu" aria-label={ariaLabel}>
      {options.map((p, i) => optionRow(p, i))}
      {customEditing && (
        <div style={{ padding: '8px 10px 4px', display: 'flex', flexDirection: 'column', gap: 10, borderTop: '1px solid var(--border-subtle)', marginTop: 4 }}>
          <div>
            <label className="text-xs" style={{ display: 'block', color: 'var(--text-secondary)', fontWeight: 600, marginBottom: 6 }}>Start date</label>
            <DatePicker value={draftFrom} onChange={setDraftFrom} placeholder="Start date" ariaLabel="Custom range start date" contentZIndex={CALENDAR_Z} />
          </div>
          <div>
            <label className="text-xs" style={{ display: 'block', color: 'var(--text-secondary)', fontWeight: 600, marginBottom: 6 }}>End date</label>
            <DatePicker value={draftTo} onChange={setDraftTo} min={draftFrom || undefined} placeholder="End date" ariaLabel="Custom range end date" contentZIndex={CALENDAR_Z} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button variant="primary" size="small" onClick={applyCustom} disabled={!isCustomValid(draftFrom, draftTo)}>Apply</Button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div ref={wrap} style={{ position: 'relative', display: phone ? 'block' : 'inline-block', width: phone ? '100%' : undefined, maxWidth: '100%' }}>
      {trigger}
      {open && !phone && (
        <div
          className="mo-daterange-panel"
          style={{
            position: 'absolute', top: 'calc(100% + 6px)', left: 0, zIndex: 1100, width: 280, maxWidth: '90vw',
            padding: 4, background: 'var(--bg-card)', border: '1px solid var(--border-strong)',
            borderRadius: 'var(--radius-medium)', boxShadow: 'var(--shadow-overlay)',
          }}
        >
          {panelBody}
        </div>
      )}
      {open && phone && (
        <PhoneSheet onClose={close}>{panelBody}</PhoneSheet>
      )}
    </div>
  );
}

/** The panel as a bottom sheet on phones (dialog style, full width). */
function PhoneSheet({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  const overlay: CSSProperties = {
    position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 1200,
    display: 'flex', alignItems: 'flex-end',
  };
  const sheet: CSSProperties = {
    width: '100%', background: 'var(--bg-card)', borderTopLeftRadius: 'var(--radius-medium)',
    borderTopRightRadius: 'var(--radius-medium)', boxShadow: 'var(--shadow-overlay)',
    padding: 8, paddingBottom: 'calc(8px + env(safe-area-inset-bottom))',
  };
  return (
    <div style={overlay} onClick={onClose}>
      <div style={sheet} onClick={(e) => e.stopPropagation()}>{children}</div>
    </div>
  );
}
