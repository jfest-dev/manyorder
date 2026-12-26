import { useState, useRef } from 'react';
import { Toast } from './Toast';
import { Eye, Link2, MailWarning } from 'lucide-react';
import { Sidebar } from './Sidebar';
import { BottomNav } from './BottomNav';
import { PhoneBottomBar } from './PhoneBottomBar';
import { HeaderStoreSwitcher } from './HeaderStoreSwitcher';
import { ChipBar, ChipButton } from './ChipBar';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useScrollShrink } from '../hooks/useScrollShrink';
import { useBarsForcedFull } from '../hooks/useBarsForcedFull';
import { pagePadding } from '../lib/layout';
import { useAuth } from '../context/AuthContext';
import { authApi } from '../lib/api';
import { shopUrl } from '../lib/shopUrl';
import { copyText } from '../lib/copyText';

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
  /** The account's store cap, so the switcher can offer Add a store below it. */
  storeLimit?: number;
}

/** Screens with their own full-width action buttons at the bottom; the phone bar
 *  steps aside on these so it never collides with Save / Create. */
const BAR_HIDDEN_SCREENS = new Set<string>(['orders-add', 'orders-edit']);

export function AppShell({
  children,
  activeItem,
  onNavigate,
  stores,
  activeStoreId,
  onStoreChange,
  unseenCounts,
  storeLimit = 0,
}: AppShellProps) {
  const isDesktop = useMediaQuery('(min-width: 768px)');
  // One responsive side gap for the whole app frame; screens must not add their own.
  const PAGE_PAD = pagePadding(isDesktop);
  const { user } = useAuth();
  // Owners (not staff) may create stores; staff never see the Add a store row.
  const isOwner = user?.role === 'MERCHANT';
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

  // One scroll signal drives both bars: scrolled down shrinks/hides, scrolled up
  // or at the top restores. It is held full while a field is focused or a dialog,
  // sheet, the More menu or a chip menu is open (useBarsForcedFull). The chips hide
  // on every screen size; the bottom pill is phone only.
  const forcedFull = useBarsForcedFull();
  const scrolledDown = useScrollShrink(activeItem, !forcedFull);
  const chipsHidden = scrolledDown;
  const compact = !isDesktop && scrolledDown;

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
    // One shared helper for every address: it leaves no focused helper element
    // behind, so the floating bars never get stuck full after a copy.
    void copyText(url).then((ok) => {
      showCopyNotice(ok ? 'Store link copied' : `Copy this link: ${url}`);
    });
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
            isOwner={isOwner}
            storeLimit={storeLimit}
          />
        )}

        {/* Main Content Area. No top bar: what lived there is now floating chips at
            the top of the scroll area (see ChipBar below), so the content scrolls
            underneath them. */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', minWidth: 0 }}>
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
              // The ChipBar owns the top gap (16 above the chips, then 16 below), so
              // the content has no top padding of its own and the page title starts
              // 76 from the top on every screen. Side gap stays the shared page pad.
              paddingTop: 0,
              paddingLeft: PAGE_PAD,
              paddingRight: PAGE_PAD,
              // Room so the last item clears the floating pill: its 56 height plus the
              // 12 top and 12 bottom margins plus the safe area. The pill shrinking only
              // frees more room, so the padding stays constant and the page never reflows.
              paddingBottom: showBottomBarArea
                ? 'calc(56px + 12px + 12px + env(safe-area-inset-bottom))'
                : PAGE_PAD,
            }}
          >
            {/* The floating chips. Phone: the store switcher on the left and Preview
                and Copy link as round icon chips on the right. Desktop: the logo
                moved to the sidebar, so only the Preview and Copy link pill chips sit
                at the top right. The row stays put while the content scrolls under it
                and is never clipped, so the switcher menu opens freely. */}
            <ChipBar
              hidden={chipsHidden}
              left={!isDesktop && hasStores ? (
                <HeaderStoreSwitcher
                  stores={stores}
                  activeStoreId={activeStoreId}
                  onStoreChange={onStoreChange}
                  unseenCounts={unseenCounts}
                  isOwner={isOwner}
                  storeLimit={storeLimit}
                  onAddStore={() => onNavigate('stores-create')}
                />
              ) : undefined}
              right={
                <>
                  <ChipButton onClick={openStorePreview} ariaLabel="Preview store page" iconOnly={!isDesktop}>
                    <Eye size={isDesktop ? 16 : 20} />
                    {isDesktop && 'Preview store page'}
                  </ChipButton>
                  <ChipButton onClick={copyStoreLink} ariaLabel="Copy store link" iconOnly={!isDesktop}>
                    <Link2 size={isDesktop ? 16 : 20} />
                    {isDesktop && 'Copy store link'}
                  </ChipButton>
                </>
              }
            />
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
          <PhoneBottomBar hidden={BAR_HIDDEN_SCREENS.has(activeItem)}>
            <BottomNav activeItem={activeItem} onNavigate={onNavigate} unseenCount={unseenForActive} compact={compact} />
          </PhoneBottomBar>
        )}

        {copyNotice && <Toast message={copyNotice} />}
      </div>
  );
}
