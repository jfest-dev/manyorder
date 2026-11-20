import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Check } from 'lucide-react';
import { cloudinaryImage, cloudinarySrcSet } from '../lib/cloudinary';

interface StoreData {
  id: string;
  name: string;
  color: string;
  logo?: string;
}

interface Props {
  stores: StoreData[];
  activeStoreId: string;
  onStoreChange: (storeId: string) => void;
  /** Unseen new-order count per store id, for the dot + per-store badge. */
  unseenCounts?: Record<string, number>;
}

const initials = (name: string) =>
  name.split(' ').filter(Boolean).map((w) => w[0]).join('').toUpperCase().slice(0, 2);

/**
 * Compact store switcher for the phone top header (the desktop sidebar keeps its
 * own). Shows the active store's logo + name and opens a list to switch; mirrors
 * the sidebar switcher's visuals without introducing new colours.
 */
export function HeaderStoreSwitcher({ stores, activeStoreId, onStoreChange, unseenCounts = {} }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const openRef = useRef(open);
  openRef.current = open;

  const active = stores.find((s) => s.id === activeStoreId) || stores[0];
  const otherHasNew = stores.some((s) => s.id !== activeStoreId && (unseenCounts[s.id] ?? 0) > 0);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (openRef.current && ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  if (!active) return null;

  return (
    <div ref={ref} style={{ position: 'relative', minWidth: 0, flex: 1 }}>
      <button
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Current store ${active.name}. Switch store`}
        style={{
          display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, maxWidth: '100%',
          background: open ? 'var(--bg-card-subtle)' : 'transparent', border: 'none',
          borderRadius: 'var(--radius-field)', cursor: 'pointer', padding: '6px 8px',
        }}
      >
        <span
          style={{
            width: '28px', height: '28px', borderRadius: 'var(--radius-field)', flexShrink: 0,
            background: active.logo ? 'transparent' : active.color, overflow: 'hidden',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: 'white', fontSize: '12px', fontWeight: 600, border: '1px solid var(--border-subtle)',
          }}
        >
          {active.logo ? (
            <img src={cloudinaryImage(active.logo, 56, 'logo')} srcSet={cloudinarySrcSet(active.logo, 56, 'logo')}
              width={56} height={56} alt={active.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          ) : initials(active.name)}
        </span>
        <span className="text-small" style={{
          fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden',
          textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0,
        }}>
          {active.name}
        </span>
        {otherHasNew && !open && (
          <span aria-label="Another store has new orders"
            style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#DC2626', flexShrink: 0 }} />
        )}
        <ChevronDown size={16} style={{
          color: 'var(--text-muted)', flexShrink: 0,
          transform: open ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s ease',
        }} />
      </button>

      {open && (
        <div
          role="menu"
          style={{
            position: 'absolute', top: 'calc(100% + 6px)', left: 0, minWidth: '240px', maxWidth: '80vw',
            background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '12px',
            boxShadow: 'var(--shadow-overlay)', zIndex: 100, overflow: 'hidden', padding: '6px',
          }}
        >
          <div style={{ maxHeight: '240px', overflowY: 'auto' }}>
            {stores.map((store) => {
              const isActive = store.id === activeStoreId;
              const count = unseenCounts[store.id] ?? 0;
              return (
                <button
                  key={store.id}
                  role="menuitemradio"
                  aria-checked={isActive}
                  onClick={() => { onStoreChange(store.id); setOpen(false); }}
                  style={{
                    width: '100%', display: 'flex', gap: '10px', alignItems: 'center', padding: '8px 10px',
                    borderRadius: 'var(--radius-field)', background: isActive ? 'var(--bg-card-subtle)' : 'transparent',
                    border: 'none', cursor: 'pointer', textAlign: 'left',
                  }}
                >
                  <span style={{
                    width: '28px', height: '28px', borderRadius: '50%', flexShrink: 0,
                    background: store.logo ? 'transparent' : store.color, overflow: 'hidden',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    color: 'white', fontSize: '11px', fontWeight: 600,
                  }}>
                    {store.logo ? (
                      <img src={cloudinaryImage(store.logo, 56, 'logo')} srcSet={cloudinarySrcSet(store.logo, 56, 'logo')}
                        width={56} height={56} alt={store.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : initials(store.name)}
                  </span>
                  <span className="text-small" style={{
                    flex: 1, minWidth: 0, fontWeight: isActive ? 600 : 500, color: 'var(--text-primary)',
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  }}>
                    {store.name}
                  </span>
                  {count > 0 && (
                    <span aria-label={`${count} new orders`} style={{
                      minWidth: '18px', height: '18px', padding: '0 5px', borderRadius: '9px',
                      background: '#DC2626', color: '#FFFFFF', fontSize: '11px', fontWeight: 700,
                      display: 'inline-flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1, flexShrink: 0,
                    }}>
                      {count > 99 ? '99+' : count}
                    </span>
                  )}
                  {isActive && <Check size={16} color="var(--primary-solid)" style={{ flexShrink: 0 }} />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
