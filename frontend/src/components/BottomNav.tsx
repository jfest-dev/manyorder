import { useEffect, useState } from 'react';
import { MoreHorizontal, LogOut, type LucideIcon } from 'lucide-react';
import { BOTTOM_TABS, MORE_ITEMS, activeBottomTab } from './merchantMenu';
import { useConfirm } from './ConfirmDialog';
import { useAuth } from '../context/AuthContext';
import logoImage from '../assets/manyorder-logo.png';

interface Props {
  activeItem: string;
  onNavigate: (screen: string) => void;
  /** Unseen new-order count for the active store (badges the Orders tab). */
  unseenCount?: number;
}

const BAR_HEIGHT = 56;

/** One tab button: icon over a short label, with an optional count badge. */
function Tab({ icon: Icon, label, active, onClick, badge, ariaLabel }: {
  icon: LucideIcon; label: string; active: boolean; onClick: () => void; badge?: number; ariaLabel?: string;
}) {
  const color = active ? 'var(--primary-solid)' : 'var(--text-muted)';
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel ?? label}
      aria-current={active ? 'page' : undefined}
      style={{
        flex: 1, minWidth: 0, height: BAR_HEIGHT, border: 'none', background: 'transparent',
        cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center',
        justifyContent: 'center', gap: '3px', color, padding: '4px 0',
      }}
    >
      <span style={{ position: 'relative', display: 'inline-flex' }}>
        <Icon size={22} strokeWidth={active ? 2.4 : 2} />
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
      <span style={{ fontSize: '11px', fontWeight: active ? 700 : 500, lineHeight: 1 }}>{label}</span>
    </button>
  );
}

/**
 * Phone bottom navigation: Home, Orders (with the new-order badge), Products,
 * Customers, and More. More opens a sheet with the remaining destinations and
 * Log out. Respects the bottom safe area; uses only existing colour tokens.
 */
export function BottomNav({ activeItem, onNavigate, unseenCount = 0 }: Props) {
  const [moreOpen, setMoreOpen] = useState(false);
  const confirm = useConfirm();
  const { logout } = useAuth();
  const current = activeBottomTab(activeItem);

  // Close the sheet whenever we navigate elsewhere.
  useEffect(() => { setMoreOpen(false); }, [activeItem]);

  const go = (screen: string) => { setMoreOpen(false); onNavigate(screen); };

  const signOut = async () => {
    if (await confirm({ title: 'Sign out', message: 'Sign out of your account?', confirmLabel: 'Sign out' })) {
      setMoreOpen(false);
      logout();
    }
  };

  return (
    <>
      <nav
        aria-label="Primary"
        style={{
          position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 80,
          background: 'var(--bg-card)', borderTop: '1px solid var(--border-subtle)',
          paddingBottom: 'env(safe-area-inset-bottom)',
          display: 'flex', alignItems: 'stretch',
        }}
      >
        {BOTTOM_TABS.map((t) => (
          <Tab
            key={t.screen}
            icon={t.icon}
            label={t.label}
            active={current === activeBottomTab(t.screen)}
            onClick={() => go(t.screen)}
            badge={t.screen === 'orders-all' ? unseenCount : undefined}
            ariaLabel={t.screen === 'orders-all' && unseenCount > 0 ? `Orders, ${unseenCount} new` : t.label}
          />
        ))}
        <Tab
          icon={MoreHorizontal}
          label="More"
          active={current === 'more' || moreOpen}
          onClick={() => setMoreOpen(true)}
          ariaLabel="More menu"
        />
      </nav>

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
            {MORE_ITEMS.map((m) => {
              const Icon = m.icon;
              const active = activeItem === m.screen;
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
            <div style={{ borderTop: '1px solid var(--border-subtle)', margin: '6px 4px', paddingTop: '6px' }}>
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

export { BAR_HEIGHT as BOTTOM_NAV_HEIGHT };
