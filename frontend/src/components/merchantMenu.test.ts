import { describe, it, expect } from 'vitest';
import { MENU, BOTTOM_TABS, MORE_ITEMS, activeBottomTab } from './merchantMenu';

describe('merchantMenu — one shared source for sidebar and bottom bar', () => {
  it('the bottom bar has the four primary tabs in order', () => {
    expect(BOTTOM_TABS.map((t) => t.label)).toEqual(['Home', 'Orders', 'Products', 'Customers']);
    expect(BOTTOM_TABS.map((t) => t.screen)).toEqual(['dashboard', 'orders-all', 'products-all', 'customers']);
  });

  it('More holds the remaining destinations in order', () => {
    expect(MORE_ITEMS.map((m) => m.label)).toEqual(['Marketing', 'Delivery', 'Categories', 'Settings', 'All stores']);
  });

  it('every destination has an icon so the two navigations can never show a blank', () => {
    for (const dest of [...BOTTOM_TABS, ...MORE_ITEMS]) expect(typeof dest.icon).toBe('object');
  });

  it('maps a screen to the tab that should read as active', () => {
    expect(activeBottomTab('dashboard')).toBe('dashboard');
    expect(activeBottomTab('orders-all')).toBe('orders');
    expect(activeBottomTab('orders-edit')).toBe('orders');
    expect(activeBottomTab('products-all')).toBe('products');
    expect(activeBottomTab('products-add')).toBe('products');
    expect(activeBottomTab('customers')).toBe('customers');
    // Everything behind More reads as the More tab, including a product sub-screen.
    expect(activeBottomTab('products-categories')).toBe('more');
    expect(activeBottomTab('settings')).toBe('more');
    expect(activeBottomTab('marketing')).toBe('more');
    expect(activeBottomTab('stores-all')).toBe('more');
    expect(activeBottomTab('stores-create')).toBe('more');
  });

  it('Categories in More points at the same screen the sidebar uses', () => {
    expect(MENU.categories.screen).toBe('products-categories');
    expect(MENU.stores.screen).toBe('stores-all');
  });
});
