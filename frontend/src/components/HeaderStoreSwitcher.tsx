import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Check, Plus } from 'lucide-react';
import { ShopPicture } from './ShopPicture';
import { chipSurface } from './ChipBar';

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
  /** Owner only (staff never create stores). Defaults to hidden. */
  isOwner?: boolean;
  /** The account's store cap; the add row hides once the list reaches it. */
  storeLimit?: number;
  /** Open the create store screen (goes through the app's guarded navigation). */
  onAddStore?: () => void;
}

/**
 * Compact store switcher for the phone chip row (the desktop sidebar keeps its
 * own). A floating chip showing the active store's logo + name that opens a list
 * to switch. Its menu floats above everything and is never clipped, because the
 * chip row has no overflow:hidden (unlike the old top bar, which hid it).
 */
export function HeaderStoreSwitcher({ stores, activeStoreId, onStoreChange, unseenCounts = {}, isOwner = false, storeLimit = 0, onAddStore }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const openRef = useRef(open);
  openRef.current = open;

  const active = stores.find((s) => s.id === activeStoreId) || stores[0];
  const otherHasNew = stores.some((s) => s.id !== activeStoreId && (unseenCounts[s.id] ?? 0) > 0);
  // Owners under their store cap can add a store from the bottom of the list.
  const canAddStore = !!onAddStore && isOwner && stores.length < storeLimit;

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (openRef.current && ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  if (!active) return null;

  return (
    <div ref={ref} style={{ position: 'relative', minWidth: 0, maxWidth: '62vw', pointerEvents: 'auto' }}>
      <button
        className="mo-chip"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Current store ${active.name}. Switch store`}
        style={{
          ...chipSurface,
          display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, maxWidth: '100%',
          height: '44px', cursor: 'pointer', padding: '0 12px',
        }}
      >
        <ShopPicture as="span" size={28} name={active.name} logoUrl={active.logo} color={active.color} bordered />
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
            background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '16px',
            boxShadow: 'var(--shadow-overlay)', zIndex: 100, overflow: 'hidden', padding: '4px',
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
                  className="mo-menu-row"
                  onClick={() => { onStoreChange(store.id); setOpen(false); }}
                  style={{
                    width: '100%', display: 'flex', gap: '10px', alignItems: 'center', padding: '8px 10px',
                    borderRadius: 'var(--radius-field)', background: isActive ? 'var(--bg-card-subtle)' : 'transparent',
                    border: 'none', cursor: 'pointer', textAlign: 'left',
                  }}
                >
                  <ShopPicture as="span" size={28} name={store.name} logoUrl={store.logo} color={store.color} />
                  <span className="text-small" style={{
                    flex: 1, minWidth: 0, fontWeight: isActive ? 600 : 400, color: 'var(--text-primary)',
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  }}>
                    {store.name}
                  </span>
                  {count > 0 && (
                    <span aria-label={`${count} new orders`} style={{
                      minWidth: '18px', height: '18px', padding: '0 5px', borderRadius: 'var(--radius-pill)',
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
          {canAddStore && (
            // A plain action row pinned under the (scrolling) store list, set off by the
            // same divider the app's dropdowns use. Not a store: a plus in place of a logo.
            <div style={{ borderTop: '1px solid var(--border-subtle)', marginTop: '4px', paddingTop: '4px' }}>
              <button
                role="menuitem"
                className="mo-menu-row"
                onClick={() => { onAddStore?.(); setOpen(false); }}
                style={{
                  width: '100%', display: 'flex', gap: '10px', alignItems: 'center', padding: '8px 10px',
                  borderRadius: 'var(--radius-field)', background: 'transparent', border: 'none',
                  cursor: 'pointer', textAlign: 'left',
                }}
              >
                <span aria-hidden="true" style={{ width: '28px', height: '28px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Plus size={18} color="var(--text-secondary)" />
                </span>
                <span className="text-small" style={{ color: 'var(--text-primary)' }}>Add a store</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
