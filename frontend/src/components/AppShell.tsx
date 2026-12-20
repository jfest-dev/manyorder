import { useState, useEffect, useRef } from 'react';
import { Toast } from './Toast';
import { Eye, Link2, MailWarning } from 'lucide-react';
import { Sidebar } from './Sidebar';
import { BottomNav } from './BottomNav';
import { HeaderStoreSwitcher } from './HeaderStoreSwitcher';
import {
  useBottomNavForcedHidden, useReportBottomBarVisible,
} from './bottomNavVisibility';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useScrollShrink } from '../hooks/useScrollShrink';
import { useBarsForcedFull } from '../hooks/useBarsForcedFull';
import { pagePadding } from '../lib/layout';
import { useAuth } from '../context/AuthContext';
import { authApi } from '../lib/api';
import { shopUrl } from '../lib/shopUrl';
import logoImage from '../assets/manyorder-logo.png';

interface Store {
  id: string;
  name: string;
  slug: string;
  color: string;
  logo?: string;
}

interface AppShellProps {
  children: React.ReactNode;
  activeItem: string;
  onNavigate: (item: string) => void;
  stores: Store[];
  activeStoreId: string;
  onStoreChange: (storeId: string) => void;
  /** Unseen new-order count per store id, for the sidebar/bottom-bar badge. */
  unseenCounts?: Record<string, number>;
}

/** Screens with their own full-width action buttons at the bottom; the phone bar
 *  steps aside on these so it never collides with Save / Create. */
const BAR_HIDDEN_SCREENS = new Set<string>(['orders-add', 'orders-edit']);

/** The phone bottom bar, hidden while the keyboard is open or a full-screen overlay
 *  (e.g. the long-text editor) is up, and on the screens listed above. */
function PhoneBottomBar({ activeItem, onNavigate, unseenCount, compact }: {
  activeItem: string; onNavigate: (s: string) => void; unseenCount: number; compact: boolean;
}) {
  const forcedHidden = useBottomNavForcedHidden();
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const onResize = () => setKeyboardOpen(window.innerHeight - vv.height > 150);
    vv.addEventListener('resize', onResize);
    onResize();
    return () => vv.removeEventListener('resize', onResize);
  }, []);

  const visible = !(BAR_HIDDEN_SCREENS.has(activeItem) || forcedHidden || keyboardOpen);
  // Report the bar's real on-screen state so a toast can lift above it only here.
  useReportBottomBarVisible(visible);
  if (!visible) return null;
  return <BottomNav activeItem={activeItem} onNavigate={onNavigate} unseenCount={unseenCount} compact={compact} />;
}

export function AppShell({
  children,
  activeItem,
  onNavigate,
  stores,
  activeStoreId,
  onStoreChange,
  unseenCounts,
}: AppShellProps) {
  const isDesktop = useMediaQuery('(min-width: 768px)');
  // One responsive side gap for the whole app frame; screens must not add their own.
  const PAGE_PAD = pagePadding(isDesktop);
  const { user } = useAuth();
  const [isSidebarOpen] = useState(true);
  const [copyNotice, setCopyNotice] = useState<string | null>(null);
  const copyNoticeTimer = useRef<number | null>(null);

  // Email-verification nag: a non-blocking reminder shown until the account is
  // verified, with a one-tap resend.
  const [resendState, setResendState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const resendVerification = async () => {
    if (resendState === 'sending') return;
    setResendState('sending');
    try {
      await authApi.resendVerification();
    } catch {
      // The endpoint is intentionally generic; treat any outcome as "sent".
    } finally {
      setResendState('sent');
    }
  };
  const showVerifyNag = user != null && !user.verified;

  const hasStores = stores.length > 0;
  const showBottomBarArea = !isDesktop && hasStores && !BAR_HIDDEN_SCREENS.has(activeItem);
  const unseenForActive = (unseenCounts ?? {})[activeStoreId] ?? 0;

  // Phone only: shrink the bars when the page is scrolled down, but never while a
  // field is focused or a dialog, sheet or the More menu is open.
  const forcedFull = useBarsForcedFull();
  const compact = useScrollShrink(activeItem, !isDesktop && !forcedFull);
  // Phone only: the top bar collapses together with the bottom pill shrinking.
  const topBarCollapsed = !isDesktop && compact;

  const openStorePreview = () => {
    const s = stores.find((x) => x.id === activeStoreId);
    if (!s) return;
    window.open(shopUrl(s.slug), '_blank');
  };

  // Shared-Toast confirmation for the copy-link action (replaces native alert()).
  const showCopyNotice = (msg: string) => {
    setCopyNotice(msg);
    if (copyNoticeTimer.current) window.clearTimeout(copyNoticeTimer.current);
    copyNoticeTimer.current = window.setTimeout(() => setCopyNotice(null), 2400);
  };

  const copyStoreLink = () => {
    const s = stores.find((x) => x.id === activeStoreId);
    if (!s) return;
    const url = shopUrl(s.slug);

    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(url)
        .then(() => showCopyNotice('Store link copied'))
        .catch(() => {
          const textarea = document.createElement('textarea');
          textarea.value = url;
          textarea.style.position = 'fixed';
          textarea.style.opacity = '0';
          document.body.appendChild(textarea);
          textarea.select();
          try {
            document.execCommand('copy');
            showCopyNotice('Store link copied');
          } catch {
            showCopyNotice(`Copy this link: ${url}`);
          }
          document.body.removeChild(textarea);
        });
      return;
    }

    const textarea = document.createElement('textarea');
    textarea.value = url;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    try {
      document.execCommand('copy');
      showCopyNotice('Store link copied');
    } catch {
      showCopyNotice(`Copy this link: ${url}`);
    }
    document.body.removeChild(textarea);
  };

  // Dynamic viewport height (100dvh) so the shell matches the visible area as the
  // Safari toolbar shows/hides, instead of 100vh cutting off the edges.
  return (
      <div style={{ display: 'flex', height: '100dvh', overflow: 'hidden', position: 'relative' }}>
        {/* Desktop Sidebar (unchanged). On phones the bottom bar replaces it. */}
        {isDesktop && (
          <Sidebar
            activeItem={activeItem}
            onNavigate={onNavigate}
            stores={stores}
            activeStoreId={activeStoreId}
            onStoreChange={onStoreChange}
            unseenCounts={unseenCounts}
            isOpen={isSidebarOpen}
          />
        )}

        {/* Main Content Area */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', minWidth: 0 }}>
          {/* Top Bar. On phones it slides up out of view when the page is scrolled
              down (height and opacity to 0, 200ms, off under reduced motion) and the
              content area grows into the freed space with no gap. Sticky headers and
              rows inside screens are positioned against this scroll container, whose
              top moves with the bar, so their offsets stay correct without change. */}
          <div
            className="mo-topbar"
            style={{
              height: topBarCollapsed ? '0px' : '56px',
              opacity: topBarCollapsed ? 0 : 1,
              overflow: 'hidden',
              pointerEvents: topBarCollapsed ? 'none' : undefined,
              background: 'var(--bg-card)',
              borderBottom: topBarCollapsed ? 'none' : '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              // Phone: trim the left pad by the switcher button's own 8px inset so the
              // shop picture lines up with the page's 16px side margin.
              padding: isDesktop ? '0 16px' : '0 16px 0 8px',
              gap: '12px',
              flexShrink: 0,
            }}
          >
            {/* ManyOrder logo + wordmark, desktop only. On phones the store switcher
                takes the far-left slot instead, so the logo is not shown there. */}
            {isDesktop && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flexShrink: 0 }}>
                <img
                  src={logoImage}
                  alt="ManyOrder"
                  style={{ width: '32px', height: '32px', borderRadius: 'var(--radius-field)', flexShrink: 0 }}
                />
                <span style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-primary)' }}>ManyOrder</span>
              </div>
            )}

            {/* Phone: store switcher where the store name belongs. */}
            {!isDesktop && hasStores && (
              <HeaderStoreSwitcher
                stores={stores}
                activeStoreId={activeStoreId}
                onStoreChange={onStoreChange}
                unseenCounts={unseenCounts}
              />
            )}

            {/* On desktop this spacer pushes the actions right; on phone the store
                switcher already fills the row. */}
            {isDesktop && <div style={{ flex: 1 }} />}

            {/* Preview and Copy Link Buttons. On mobile they collapse to icon-only
                squares; text returns on desktop. */}
            <div style={{ display: 'flex', gap: '8px', flexShrink: 0 }}>
              <button
                onClick={openStorePreview}
                aria-label="Preview store page"
                title="Preview store page"
                style={{
                  height: '36px',
                  width: isDesktop ? undefined : '36px',
                  padding: isDesktop ? '0 14px' : '0',
                  fontSize: '13px',
                  fontWeight: 500,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-field)',
                  background: 'transparent',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  whiteSpace: 'nowrap',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = 'var(--bg-card-subtle)';
                  e.currentTarget.style.borderColor = 'var(--border-strong)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = 'transparent';
                  e.currentTarget.style.borderColor = 'var(--border-subtle)';
                }}
              >
                {isDesktop ? 'Preview store page' : <Eye size={18} />}
              </button>

              <button
                onClick={copyStoreLink}
                aria-label="Copy store link"
                title="Copy store link"
                style={{
                  height: '36px',
                  width: isDesktop ? undefined : '36px',
                  padding: isDesktop ? '0 14px' : '0',
                  fontSize: '13px',
                  fontWeight: 500,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  background: '#000000',
                  color: 'white',
                  border: '1px solid #000000',
                  borderRadius: 'var(--radius-field)',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  whiteSpace: 'nowrap',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = '#333333';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = '#000000';
                }}
              >
                {isDesktop ? 'Copy store link' : <Link2 size={18} />}
              </button>
            </div>
          </div>

          {/* Content. overflowX hidden so a too-wide child can't pan the whole
              screen; overflowY auto for scrolling + sticky headers. On phones the
              bottom padding leaves room so nothing hides behind the bottom bar. */}
          <div
            data-app-content
            style={{
              flex: 1,
              overflowY: 'auto',
              overflowX: 'hidden',
              background: 'var(--bg-app)',
              padding: PAGE_PAD,
              // Room so the last item clears the floating pill: its 56 height plus the
              // 12 top and 12 bottom margins plus the safe area. The pill shrinking only
              // frees more room, so the padding stays constant and the page never reflows.
              paddingBottom: showBottomBarArea
                ? 'calc(56px + 12px + 12px + env(safe-area-inset-bottom))'
                : undefined,
            }}
          >
            {showVerifyNag && (
              <div
                role="status"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  flexWrap: 'wrap',
                  background: '#FEF3C7',
                  border: '1px solid #FCD34D',
                  color: '#92400E',
                  borderRadius: 'var(--card-radius)',
                  padding: '12px 16px',
                  marginBottom: '20px',
                  fontSize: '13.5px',
                }}
              >
                <MailWarning size={18} style={{ flexShrink: 0 }} />
                <span style={{ flex: 1, minWidth: '200px' }}>
                  {resendState === 'sent'
                    ? `Verification email sent to ${user?.email}. Check your inbox and spam folder.`
                    : `Please verify your email address (${user?.email}) to secure your account.`}
                </span>
                {resendState !== 'sent' && (
                  <button
                    onClick={resendVerification}
                    disabled={resendState === 'sending'}
                    style={{
                      flexShrink: 0,
                      height: '32px',
                      padding: '0 14px',
                      borderRadius: '8px',
                      border: '1px solid #92400E',
                      background: 'transparent',
                      color: '#92400E',
                      fontSize: '13px',
                      fontWeight: 600,
                      cursor: resendState === 'sending' ? 'default' : 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {resendState === 'sending' ? 'Sending…' : 'Resend verification email'}
                  </button>
                )}
              </div>
            )}
            {children}
          </div>
        </div>

        {/* Phone bottom navigation (replaces the sidebar on small screens). */}
        {!isDesktop && hasStores && (
          <PhoneBottomBar activeItem={activeItem} onNavigate={onNavigate} unseenCount={unseenForActive} compact={compact} />
        )}

        {copyNotice && <Toast message={copyNotice} />}
      </div>
  );
}
