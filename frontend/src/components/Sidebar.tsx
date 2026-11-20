import { ChevronDown, LogOut, Check } from 'lucide-react';
import { useState, useEffect, useRef } from 'react';
import { NavItem } from './NavItem';
import { MENU } from './merchantMenu';
import { cloudinaryImage, cloudinarySrcSet } from '../lib/cloudinary';
import { useConfirm } from './ConfirmDialog';
import { useAuth } from '../context/AuthContext';
import logoImage from 'figma:asset/656d97789c4d3f72628639902518b8fbf366d5ba.png';

interface StoreData {
  id: string;
  name: string;
  color: string;
  logo?: string;
}

interface SidebarProps {
  activeItem: string;
  onNavigate: (item: string) => void;
  stores: StoreData[];
  activeStoreId: string;
  onStoreChange: (storeId: string) => void;
  /** Unseen new-order count per store id: badges the Orders item for the active
   *  store, and dots the switcher for any other store with new orders. */
  unseenCounts?: Record<string, number>;
  isOpen?: boolean;
}

export function Sidebar({
  activeItem,
  onNavigate,
  stores,
  activeStoreId,
  onStoreChange,
  unseenCounts = {},
  isOpen = true
}: SidebarProps) {
  const confirm = useConfirm();
  const { logout } = useAuth();
  const [showStoreDropdown, setShowStoreDropdown] = useState(false);
  const [triggerHover, setTriggerHover] = useState(false);
  const switcherRef = useRef<HTMLDivElement>(null);
  const dropdownOpenRef = useRef(showStoreDropdown);
  dropdownOpenRef.current = showStoreDropdown;
  const activeStore = stores.find(s => s.id === activeStoreId) || stores[0];
  // Any store other than the active one with unseen orders — surfaces on the
  // switcher (collapsed dot + per-store dots) so cross-store activity is visible
  // without switching. The active store's own count shows on the Orders item.
  const otherStoreHasNew = stores.some(
    (s) => s.id !== activeStoreId && (unseenCounts[s.id] ?? 0) > 0,
  );

  // Which submenu sections are expanded. A set so multiple can stay open at
  // once - each toggles only via its own header (no click-outside close).
  const [openSections, setOpenSections] = useState<Set<string>>(new Set());
  const toggleSection = (key: string) => {
    setOpenSections((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  };

  // Close the store switcher when clicking anywhere outside it. Always-on
  // listener (guarded by the ref) so it can't miss an already-open dropdown.
  useEffect(() => {
    const onDocPointerDown = (e: MouseEvent) => {
      if (dropdownOpenRef.current && switcherRef.current && !switcherRef.current.contains(e.target as Node)) {
        setShowStoreDropdown(false);
      }
    };
    document.addEventListener('mousedown', onDocPointerDown);
    return () => document.removeEventListener('mousedown', onDocPointerDown);
  }, []);

  const getInitials = (name: string) => {
    return name
      .split(' ')
      .map(word => word[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  // Sub-item destinations are sourced from the shared MENU where they overlap with
  // the bottom bar, so the two navigations can't drift apart.
  const productSubItems = [
    { label: 'All Products', id: MENU.products.screen },
    { label: 'Add Product', id: 'products-add' },
    { label: 'Categories', id: MENU.categories.screen },
  ];

  const storeSubItems = [
    { label: 'All Stores', id: MENU.stores.screen },
    { label: 'Create Store', id: 'stores-create' },
  ];

  const orderSubItems = [
    { label: 'All Orders', id: MENU.orders.screen },
    { label: 'Add Order', id: 'orders-add' },
  ];

  const handleProductSubItem = (subItemId: string) => {
    onNavigate(subItemId);
  };

  const handleStoreSubItem = (subItemId: string) => {
    onNavigate(subItemId);
  };

  const handleOrderSubItem = (subItemId: string) => {
    onNavigate(subItemId);
  };

  return (
    <div
      style={{
        width: isOpen ? '256px' : '0',
        height: '100%',
        background: 'var(--bg-card)',
        borderRight: isOpen ? '1px solid var(--border-subtle)' : 'none',
        display: 'flex',
        flexDirection: 'column',
        overflowY: 'auto',
        overflowX: 'hidden',
        transition: 'width 0.3s ease',
        flexShrink: 0,
      }}
    >
      {isOpen && stores.length > 0 && (
        <>
          {/* //Store Switcher */}
          <div ref={switcherRef} style={{ padding: '12px', borderBottom: '1px solid var(--border-subtle)', position: 'relative' }}>
            <button
              onClick={() => setShowStoreDropdown(!showStoreDropdown)}
              onMouseEnter={() => setTriggerHover(true)}
              onMouseLeave={() => setTriggerHover(false)}
              style={{
                width: '100%',
                display: 'flex',
                gap: '10px',
                alignItems: 'center',
                background: triggerHover || showStoreDropdown ? 'var(--bg-card-subtle)' : 'transparent',
                border: 'none',
                borderRadius: 'var(--radius-field)',
                cursor: 'pointer',
                padding: '8px',
                transition: 'background 0.15s ease',
              }}
            >
              {/* Store Logo */}
              <div
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: 'var(--radius-field)',
                  background: activeStore.logo ? 'transparent' : activeStore.color,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'white',
                  fontSize: '14px',
                  fontWeight: 600,
                  overflow: 'hidden',
                  flexShrink: 0,
                  border: '1px solid var(--border-subtle)',
                }}
              >
                {activeStore.logo ? (
                  <img
                    src={cloudinaryImage(activeStore.logo, 72, 'logo')}
                    srcSet={cloudinarySrcSet(activeStore.logo, 72, 'logo')}
                    width={72}
                    height={72}
                    alt={activeStore.name}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                    }}
                  />
                ) : (
                  getInitials(activeStore.name)
                )}
              </div>

              <div style={{ flex: 1, textAlign: 'left' }}>
                <div
                  className="text-small"
                  style={{
                    fontWeight: 600,
                    color: 'var(--text-primary)',
                  }}
                >
                  {activeStore.name}
                </div>
                <div
                  className="text-xs"
                  style={{
                    color: 'var(--text-muted)',
                  }}
                >
                  Switch store
                </div>
              </div>

              {otherStoreHasNew && !showStoreDropdown && (
                <span
                  aria-label="Another store has new orders"
                  style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#DC2626', flexShrink: 0 }}
                />
              )}
              <ChevronDown
                size={16}
                style={{
                  color: 'var(--text-muted)',
                  transform: showStoreDropdown ? 'rotate(180deg)' : 'rotate(0deg)',
                  transition: 'transform 0.2s ease',
                }}
              />
            </button>

            {/* Store Dropdown */}
            {showStoreDropdown && (
              <div
                style={{
                  position: 'absolute',
                  top: '64px',
                  left: '12px',
                  right: '12px',
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: '12px',
                  boxShadow: 'var(--shadow-overlay)',
                  zIndex: 100,
                  overflow: 'hidden',
                  padding: '6px',
                }}
              >
                <div style={{ maxHeight: '200px', overflowY: 'auto' }}>
                  {stores.map((store) => {
                    const isActive = store.id === activeStoreId;
                    return (
                    <button
                      key={store.id}
                      onClick={() => {
                        onStoreChange(store.id);
                        setShowStoreDropdown(false);
                      }}
                      style={{
                        width: '100%',
                        display: 'flex',
                        gap: '10px',
                        alignItems: 'center',
                        padding: '8px 10px',
                        borderRadius: 'var(--radius-field)',
                        background: isActive ? 'var(--bg-card-subtle)' : 'transparent',
                        border: 'none',
                        cursor: 'pointer',
                        transition: 'background 0.15s ease',
                      }}
                      onMouseEnter={(e) => {
                        if (!isActive) {
                          e.currentTarget.style.background = 'var(--bg-card-subtle)';
                        }
                      }}
                      onMouseLeave={(e) => {
                        if (!isActive) {
                          e.currentTarget.style.background = 'transparent';
                        }
                      }}
                    >
                      <div
                        style={{
                          width: '28px',
                          height: '28px',
                          borderRadius: '50%',
                          background: store.logo ? 'transparent' : store.color,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: 'white',
                          fontSize: '11px',
                          fontWeight: 600,
                          overflow: 'hidden',
                          flexShrink: 0,
                        }}
                      >
                        {store.logo ? (
                          <img
                            src={cloudinaryImage(store.logo, 56, 'logo')}
                            srcSet={cloudinarySrcSet(store.logo, 56, 'logo')}
                            width={56}
                            height={56}
                            alt={store.name}
                            style={{
                              width: '100%',
                              height: '100%',
                              objectFit: 'cover',
                            }}
                          />
                        ) : (
                          getInitials(store.name)
                        )}
                      </div>
                      <div style={{ textAlign: 'left', flex: 1, minWidth: 0 }}>
                        <div
                          className="text-small"
                          style={{
                            fontWeight: isActive ? 600 : 500,
                            color: 'var(--text-primary)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {store.name}
                        </div>
                      </div>
                      {(unseenCounts[store.id] ?? 0) > 0 && (
                        <span
                          aria-label={`${unseenCounts[store.id]} new orders`}
                          style={{
                            minWidth: '18px', height: '18px', padding: '0 5px', borderRadius: '9px',
                            background: '#DC2626', color: '#FFFFFF', fontSize: '11px', fontWeight: 700,
                            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                            lineHeight: 1, flexShrink: 0,
                          }}
                        >
                          {(unseenCounts[store.id] ?? 0) > 99 ? '99+' : unseenCounts[store.id]}
                        </span>
                      )}
                      {isActive && (
                        <Check size={16} color="var(--primary-solid)" style={{ flexShrink: 0 }} />
                      )}
                    </button>
                    );
                  })}
                </div>
                
                {/* Sign Out Button */}
                <div style={{ borderTop: '1px solid var(--border-subtle)', marginTop: '6px', paddingTop: '6px' }}>
                  <button
                    onClick={async () => {
                      if (await confirm({ title: 'Sign out', message: 'Sign out of your account?', confirmLabel: 'Sign out' })) {
                        setShowStoreDropdown(false);
                        logout(); // clears the JWT + user state and redirects to /signin
                      }
                    }}
                    style={{
                      width: '100%',
                      display: 'flex',
                      gap: '10px',
                      alignItems: 'center',
                      padding: '8px 10px',
                      borderRadius: 'var(--radius-field)',
                      background: 'transparent',
                      border: 'none',
                      cursor: 'pointer',
                      fontSize: '13px',
                      color: 'var(--text-secondary)',
                      transition: 'background 0.15s ease',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = 'var(--bg-card-subtle)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'transparent';
                    }}
                  >
                    <LogOut size={16} />
                    Sign Out
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Navigation */}
          <nav style={{ flex: 1, padding: '12px 8px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <NavItem
              icon={MENU.dashboard.icon}
              label="Dashboard"
              active={activeItem === MENU.dashboard.screen}
              onClick={() => onNavigate(MENU.dashboard.screen)}
            />

            <NavItem
              icon={MENU.orders.icon}
              label="Orders"
              active={activeItem.startsWith('orders-')}
              onClick={() => {}}
              badge={unseenCounts[activeStoreId] ?? 0}
              subItems={orderSubItems}
              activeSubItem={activeItem}
              onSubItemClick={handleOrderSubItem}
              isExpanded={openSections.has('orders')}
              onToggleExpand={() => toggleSection('orders')}
            />

            <NavItem
              icon={MENU.products.icon}
              label="Products"
              active={activeItem.startsWith('products-')}
              onClick={() => {}}
              subItems={productSubItems}
              activeSubItem={activeItem}
              onSubItemClick={handleProductSubItem}
              isExpanded={openSections.has('products')}
              onToggleExpand={() => toggleSection('products')}
            />

            <NavItem
              icon={MENU.customers.icon}
              label="Customers"
              active={activeItem === MENU.customers.screen}
              onClick={() => onNavigate(MENU.customers.screen)}
            />

            <NavItem
              icon={MENU.marketing.icon}
              label="Marketing"
              active={activeItem === MENU.marketing.screen}
              onClick={() => onNavigate(MENU.marketing.screen)}
            />

            <NavItem
              icon={MENU.delivery.icon}
              label="Delivery"
              active={activeItem === MENU.delivery.screen}
              onClick={() => onNavigate(MENU.delivery.screen)}
            />

            <NavItem
              icon={MENU.stores.icon}
              label="Stores"
              active={activeItem.startsWith('stores-')}
              onClick={() => {}}
              subItems={storeSubItems}
              activeSubItem={activeItem}
              onSubItemClick={handleStoreSubItem}
              isExpanded={openSections.has('stores')}
              onToggleExpand={() => toggleSection('stores')}
            />

            <div style={{ margin: '16px 0', borderTop: '1px solid var(--border-subtle)' }} />

            <NavItem
              icon={MENU.settings.icon}
              label="Settings"
              active={activeItem === MENU.settings.screen}
              onClick={() => onNavigate(MENU.settings.screen)}
            />
          </nav>

          {/*
          // Upgrade to Pro Button (hidden for mvp launch)
          <div style={{ padding: '8px' }}>
            <button
              onClick={() => onNavigate('upgrade-pro')}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '10px 12px',
                background: '#000',
                border: 'none',
                borderRadius: '6px',
                cursor: 'pointer',
                fontSize: '13px',
                fontWeight: 600,
                color: '#fff',
                transition: 'opacity 0.15s ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.opacity = '0.85';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.opacity = '1';
              }}
            >
              <Crown size={16} />
              Upgrade to Pro
            </button>
          </div>
          */}

        </>
      )}
    </div>
  );
}