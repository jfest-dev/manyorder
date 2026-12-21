import { BOTTOM_TABS, MORE_ITEMS, activeBottomTab } from './merchantMenu';
import { TabBar, type TabDef, BOTTOM_NAV_HEIGHT } from './TabBar';

interface Props {
  activeItem: string;
  onNavigate: (screen: string) => void;
  /** Unseen new-order count for the active store (badges the Orders tab). */
  unseenCount?: number;
  /** Small floating pill (icons only) when the page is scrolled down. */
  compact?: boolean;
}

/**
 * The merchant phone bottom navigation. It feeds the shared TabBar the merchant's
 * four primary tabs (Home, Orders with the new-order badge, Products, Customers),
 * the More entries and the active-tab mapping, so merchant and admin share one bar
 * with identical look and behaviour.
 */
export function BottomNav({ activeItem, onNavigate, unseenCount = 0, compact = false }: Props) {
  const tabs: TabDef[] = BOTTOM_TABS.map((t) => ({
    key: activeBottomTab(t.screen) as string,
    screen: t.screen,
    icon: t.icon,
    label: t.label,
    badge: t.screen === 'orders-all' ? unseenCount : undefined,
    ariaLabel: t.screen === 'orders-all' && unseenCount > 0 ? `Orders, ${unseenCount} new` : t.label,
  }));

  return (
    <TabBar
      tabs={tabs}
      moreItems={MORE_ITEMS}
      activeKey={activeBottomTab(activeItem)}
      isScreenActive={(screen) => activeItem === screen}
      onNavigate={onNavigate}
      resetKey={activeItem}
      compact={compact}
    />
  );
}

export { BOTTOM_NAV_HEIGHT };
