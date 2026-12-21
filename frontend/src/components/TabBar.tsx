import { useEffect, useRef, useState } from 'react';
import { MoreHorizontal, LogOut, type LucideIcon } from 'lucide-react';
import { useConfirm } from './ConfirmDialog';
import { useAuth } from '../context/AuthContext';
import logoImage from '../assets/manyorder-logo.png';

/** One primary tab. `key` is its active-state identity (compared against activeKey);
 *  `screen` is what navigates. `badge` and `ariaLabel` are optional. */
export interface TabDef {
  key: string;
  screen: string;
  icon: LucideIcon;
  label: string;
  badge?: number;
  ariaLabel?: string;
}

/** An entry revealed by the More tab. */
export interface MoreItemDef {
  screen: string;
  icon: LucideIcon;
  label: string;
}

interface Props {
  /** The primary tabs (the More tab is appended by the bar itself). */
  tabs: TabDef[];
  /** Entries shown in the More sheet above Log out (may be empty). */
  moreItems: MoreItemDef[];
  /** Which tab key reads as active, or 'more' for a More-only screen, or null. */
  activeKey: string | null;
  /** Whether a More sheet entry is the current screen (highlights that row). */
  isScreenActive: (screen: string) => boolean;
  onNavigate: (screen: string) => void;
  /** Identity of the current screen, so the sheet closes when it changes. */
  resetKey: string;
  /** Small floating pill (icons only) when the page is scrolled down. */
  compact?: boolean;
}

const FULL_HEIGHT = 56;
const COMPACT_HEIGHT = 44;

/** One tab button: icon over a short label (hidden in the compact pill), with an
 *  optional count badge. The tap area stays at least 44 tall in both states. */
function Tab({ icon: Icon, label, active, onClick, badge, ariaLabel, compact }: {
  icon: LucideIcon; label: string; active: boolean; onClick: () => void;
  badge?: number; ariaLabel?: string; compact: boolean;
}) {
  const color = active ? 'var(--primary-solid)' : 'var(--text-muted)';
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel ?? label}
      aria-current={active ? 'page' : undefined}
      style={{
        flex: 1, minWidth: '44px', height: '100%', border: 'none', background: 'transparent',
        cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center',
        justifyContent: 'center', gap: '4px', color, padding: 0,
      }}
    >
      <span style={{ position: 'relative', display: 'inline-flex' }}>
        <Icon size={compact ? 20 : 22} strokeWidth={active ? 2.4 : 2} />
        {badge != null && badge > 0 && (
          <span
            aria-hidden="true"
            style={{
              position: 'absolute', top: '-6px', left: '14px', minWidth: '16px', height: '16px',
              padding: '0 4px', borderRadius: '8px', background: '#DC2626', color: '#FFFFFF',
              fontSize: '10px', fontWeight: 700, lineHeight: '16px', textAlign: 'center',
            }}
          >
            {badge > 99 ? '99+' : badge}
          </span>
        )}
      </span>
      <span
        className="mo-bottombar-label"
        style={{
          fontSize: '11px', fontWeight: 600, lineHeight: 1, whiteSpace: 'nowrap',
          opacity: compact ? 0 : 1, height: compact ? 0 : 'auto', overflow: 'hidden',
        }}
      >
        {label}
      </span>
    </button>
  );
}

/**
 * The shared phone bottom navigation: a floating glass pill of primary tabs plus a
 * More tab. Full it is a rounded 56 tall pill inset 12 from the edges; scrolled
 * down it shrinks to a centred icon-only pill. More opens a sheet with the
 * remaining destinations and Log out. The pill floats 12 above the safe area; the
 * area beside it is not tappable so the page shows through. The merchant and the
 * admin bar both render this, passing their own tabs and More items, so the look
 * and behaviour stay identical.
 */
export function TabBar({
  tabs, moreItems, activeKey, isScreenActive, onNavigate, resetKey, compact = false,
}: Props) {
  const [moreOpen, setMoreOpen] = useState(false);
  const confirm = useConfirm();
  const { logout } = useAuth();

  // Close the sheet whenever we navigate elsewhere.
  useEffect(() => { setMoreOpen(false); }, [resetKey]);

  // Swipe down anywhere on the sheet to close it (closes once dragged past ~60px).
  const dragStartY = useRef<number | null>(null);
  const onSheetTouchStart = (e: React.TouchEvent) => { dragStartY.current = e.touches[0]?.clientY ?? null; };
  const onSheetTouchMove = (e: React.TouchEvent) => {
    if (dragStartY.current == null) return;
    if ((e.touches[0]?.clientY ?? 0) - dragStartY.current > 60) { dragStartY.current = null; setMoreOpen(false); }
  };
  const onSheetTouchEnd = () => { dragStartY.current = null; };

  const go = (screen: string) => { setMoreOpen(false); onNavigate(screen); };

  const signOut = async () => {
    if (await confirm({ title: 'Sign out', message: 'Sign out of your account?', confirmLabel: 'Sign out' })) {
      setMoreOpen(false);
      logout();
    }
  };

  return (
    <>
      <div
        style={{
          position: 'fixed', left: 0, right: 0, bottom: 'calc(12px + env(safe-area-inset-bottom))',
          zIndex: 80, display: 'flex', justifyContent: 'center', pointerEvents: 'none',
        }}
      >
        <nav
          aria-label="Primary"
          className="mo-bottombar"
          style={{
            pointerEvents: 'auto',
            height: compact ? COMPACT_HEIGHT : FULL_HEIGHT,
            width: compact ? '280px' : 'calc(100% - 24px)',
            border: '1px solid #DDDDDD', borderRadius: '999px', boxShadow: 'var(--shadow-overlay)',
            padding: '0 8px', display: 'flex', alignItems: 'stretch', overflow: 'hidden',
          }}
        >
          {tabs.map((t) => (
            <Tab
              key={t.key}
              icon={t.icon}
              label={t.label}
              compact={compact}
              active={activeKey === t.key}
              onClick={() => go(t.screen)}
              badge={t.badge}
              ariaLabel={t.ariaLabel}
            />
          ))}
          <Tab
            icon={MoreHorizontal}
            label="More"
            compact={compact}
            active={activeKey === 'more' || moreOpen}
            onClick={() => setMoreOpen((o) => !o)}
            ariaLabel="More menu"
          />
        </nav>
      </div>

      {moreOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="More menu"
          onClick={() => setMoreOpen(false)}
          style={{
            position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.45)',
            display: 'flex', alignItems: 'flex-end',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            onTouchStart={onSheetTouchStart}
            onTouchMove={onSheetTouchMove}
            onTouchEnd={onSheetTouchEnd}
            style={{
              width: '100%', background: 'var(--bg-card)', borderTopLeftRadius: '16px',
              borderTopRightRadius: '16px', borderTop: '1px solid var(--border-subtle)',
              padding: '8px 8px calc(8px + env(safe-area-inset-bottom))',
              boxShadow: 'var(--shadow-overlay)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'center', padding: '6px 0 10px' }}>
              <span style={{ width: '36px', height: '4px', borderRadius: 'var(--radius-pill)', background: 'var(--border-strong)' }} />
            </div>
            {/* Company logo header, the ManyOrder mark + wordmark exactly as the app
                shows them, presented as a brand lockup, not a menu row: a plain div
                (not tappable, no arrow, no pressed highlight, no icon box), with extra
                space around it and a thin divider below before the menu rows start. */}
            <div style={{
              display: 'flex', alignItems: 'center', gap: '10px',
              padding: '4px 12px 14px', marginBottom: '6px',
              borderBottom: '1px solid var(--border-subtle)',
            }}>
              <img src={logoImage} alt="ManyOrder" style={{ width: '32px', height: '32px', borderRadius: 'var(--radius-field)', flexShrink: 0 }} />
              <span style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-primary)' }}>ManyOrder</span>
            </div>
            {moreItems.map((m) => {
              const Icon = m.icon;
              const active = isScreenActive(m.screen);
              return (
                <button
                  key={m.screen}
                  type="button"
                  onClick={() => go(m.screen)}
                  aria-current={active ? 'page' : undefined}
                  style={{
                    width: '100%', display: 'flex', alignItems: 'center', gap: '12px', padding: '14px 12px',
                    border: 'none', borderRadius: 'var(--radius-field)', cursor: 'pointer', textAlign: 'left',
                    background: active ? 'var(--bg-card-subtle)' : 'transparent',
                    color: active ? 'var(--primary-solid)' : 'var(--text-primary)',
                    fontSize: '15px', fontWeight: active ? 600 : 500,
                  }}
                >
                  <Icon size={20} style={{ flexShrink: 0 }} />
                  {m.label}
                </button>
              );
            })}
            {/* Exactly one divider between any two groups. The lockup already draws
                a line below it, so Log out adds its own top line ONLY when menu rows
                sit between them (merchant). With no menu rows (admin) the lockup's
                line is the single divider, so Log out draws none. */}
            <div style={{
              borderTop: moreItems.length > 0 ? '1px solid var(--border-subtle)' : 'none',
              margin: '6px 4px', paddingTop: moreItems.length > 0 ? '6px' : '0',
            }}>
              <button
                type="button"
                onClick={signOut}
                style={{
                  width: '100%', display: 'flex', alignItems: 'center', gap: '12px', padding: '14px 12px',
                  border: 'none', borderRadius: 'var(--radius-field)', cursor: 'pointer', textAlign: 'left',
                  background: 'transparent', color: 'var(--text-secondary)', fontSize: '15px', fontWeight: 500,
                }}
              >
                <LogOut size={20} style={{ flexShrink: 0 }} />
                Log out
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export { FULL_HEIGHT as BOTTOM_NAV_HEIGHT };
