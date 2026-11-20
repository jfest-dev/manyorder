import {
  LayoutDashboard, ShoppingCart, Package, Users, Megaphone, Truck, Tags, Settings, Store,
  type LucideIcon,
} from 'lucide-react';

/**
 * Single source of truth for the merchant app's navigation destinations. Both the
 * desktop sidebar and the phone bottom bar read from here, so a renamed target
 * screen or a swapped icon changes in one place and the two can never drift apart.
 */
export interface MenuDest {
  /** Target screen id passed to navigateScreen. */
  screen: string;
  /** Icon shared by the sidebar and the bottom bar / More sheet. */
  icon: LucideIcon;
  /** Label shown in the bottom bar and the More sheet. */
  label: string;
}

export const MENU = {
  dashboard: { screen: 'dashboard', icon: LayoutDashboard, label: 'Home' },
  orders: { screen: 'orders-all', icon: ShoppingCart, label: 'Orders' },
  products: { screen: 'products-all', icon: Package, label: 'Products' },
  customers: { screen: 'customers', icon: Users, label: 'Customers' },
  marketing: { screen: 'marketing', icon: Megaphone, label: 'Marketing' },
  delivery: { screen: 'delivery', icon: Truck, label: 'Delivery' },
  categories: { screen: 'products-categories', icon: Tags, label: 'Categories' },
  settings: { screen: 'settings', icon: Settings, label: 'Settings' },
  stores: { screen: 'stores-all', icon: Store, label: 'All stores' },
} satisfies Record<string, MenuDest>;

/** The four primary phone tabs; the fifth tab is More. */
export const BOTTOM_TABS: MenuDest[] = [MENU.dashboard, MENU.orders, MENU.products, MENU.customers];

/** Entries revealed by the More tab (Log out is appended by the bar itself). */
export const MORE_ITEMS: MenuDest[] = [
  MENU.marketing, MENU.delivery, MENU.categories, MENU.settings, MENU.stores,
];

/** Screens that live behind the More tab, so More shows as the active tab for them. */
const MORE_SCREENS = new Set<string>([
  ...MORE_ITEMS.map((m) => m.screen),
  'stores-create', // reached from All stores
]);

/** Which bottom tab (if any) should read as active for the current screen. */
export function activeBottomTab(screen: string): 'dashboard' | 'orders' | 'products' | 'customers' | 'more' | null {
  if (screen === 'dashboard') return 'dashboard';
  if (screen.startsWith('orders-')) return 'orders';
  if (MORE_SCREENS.has(screen)) return 'more';
  if (screen.startsWith('products-')) return 'products'; // products-categories already caught by More
  if (screen === 'customers') return 'customers';
  return null;
}
