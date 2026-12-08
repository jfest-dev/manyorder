// Every label and the few short notes on the admin dashboard live here, in plain
// words. Headings are one or two words. There are no one-line explanations under
// headings or tiles: help shows only when someone taps a small "?", and only the
// handful of notes below. A test (adminStrings.test.ts) fails if a banned word appears.

export const ADMIN_STRINGS = {
  dates: {
    // Preset names and the custom date-field labels now live in the shared
    // DateRangeControl; only the custom-range validity messages remain here.
    tooLong: 'Please pick 366 days or fewer.',
    startAfterEnd: 'The start date must be on or before the end date.',
  },

  happened: {
    title: 'What happened',
    orders: 'Orders',
    sales: 'Sales',
    salesHelp: 'Completed and delivered orders only, kept separate per currency.',
    signUps: 'New sign-ups',
    signIns: 'Signed in',
    signInsHelp: 'How many different people signed in.',
    vsBefore: 'vs before',
    storesTitle: 'Shops',
    colStore: 'Shop',
    colOrders: 'Orders',
    colSales: 'Sales',
    colLastOrder: 'Last order',
    viewAllShops: 'View all shops',
    latestTitle: 'Latest orders',
    noOrders: 'No orders yet.',
    // The drill-down under the clickable "New sign-ups" tile.
    signedUpEmpty: 'No sign-ups in this period.',
    signedUpNoShop: 'No shop yet',
  },

  needsAction: {
    title: 'Needs your action',
    none: 'Nothing needs your action.',
    showAll: 'Show all',
    showLess: 'Show fewer',
    copyEmail: 'Copy',
    copied: 'Copied',
    unverified: 'Email not verified',
    // The reminder email preview, prefilled and editable before it is sent.
    reminderTitle: 'Email reminder',
    reminderSubject: 'A quick nudge about your shop {name}',
    reminderBody: 'Hi,\n\nThis is a friendly reminder about your shop {name} on ManyOrder. Open it to keep things moving and take orders.\n\nThanks,\nThe ManyOrder team',
    signupSubject: 'Open your shop on ManyOrder',
    signupBody: 'Hi {name},\n\nThanks for signing up to ManyOrder. Open your shop to add your first product and start taking orders.\n\nThanks,\nThe ManyOrder team',
    reminderSubjectLabel: 'Subject',
    reminderMessageLabel: 'Message',
    reminderSend: 'Send',
    reminderCancel: 'Cancel',
    // The category chips over the list.
    categories: {
      all: 'All',
      no_shop: 'No shop',
      no_products: 'No products',
      no_orders: 'No orders',
      waiting: 'Waiting',
    } as Record<string, string>,
    // One row per shop: each problem becomes a small tag.
    // {n} is the count for problems that can repeat (orders waiting).
    phrases: {
      store_no_products: 'no products',
      store_no_recent_orders: 'no orders in 7 days',
      order_waiting: '{n} waiting',
      store_suspended: 'suspended',
    } as Record<string, string>,
    // People who signed up but never opened a shop are shown as their own rows.
    signedUpNoStore: '{name} signed up but has no shop',
    // What to do, shown under a shop's problems.
    action: {
      store_no_products: 'Nudge the owner to add their first product.',
      store_no_recent_orders: 'Check in to see if they need help getting orders.',
      order_waiting: 'Remind the shop to confirm the order.',
      store_suspended: 'Review the shop and lift the suspension if it is fine.',
      signed_up_no_store: 'Reach out and help them open their shop.',
    } as Record<string, string>,
  },

  dropOff: {
    title: 'Where sign-ups stop',
    help: 'Each bar shows the share of sign-ups that reached that step.',
    empty: 'No sign-ups in this period.',
    steps: {
      signed_up: 'Signed up',
      verified: 'Confirmed email',
      created_store: 'Created a shop',
      added_product: 'Added a product',
      first_order: 'Got a first order',
    } as Record<string, string>,
    dropped: 'dropped here',
  },

  rightNow: {
    activeStores: 'Active shops',
    suspendedStores: 'Suspended',
    protectedStores: 'Protected',
  },

  totals: {
    merchants: 'Shops',
    archived: 'Deleted by owner',
    orders: 'Orders',
    customers: 'Customers',
    owners: 'Owners',
  },

  shops: {
    searchPlaceholder: 'Search shops',
    chips: { all: 'All', active: 'Active', suspended: 'Suspended', protected: 'Protected', deleted: 'Deleted' } as Record<string, string>,
    colShop: 'Shop',
    colOwner: 'Owner',
    colStatus: 'Status',
    colOrders30: 'Orders (30d)',
    colLastOrder: 'Last order',
    status: { ACTIVE: 'Active', SUSPENDED: 'Suspended', ARCHIVED: 'Deleted' } as Record<string, string>,
    protectedTag: 'Protected',
    none: 'No shops match.',
    count: (n: number) => `${n} ${n === 1 ? 'shop' : 'shops'}`,
    customerCount: (n: number) => `${n} ${n === 1 ? 'customer' : 'customers'}`,
    deletedWhen: 'Deleted',
  },

  deleted: {
    searchPlaceholder: 'Search deleted shops',
    colShop: 'Shop',
    colOwner: 'Owner',
    colWhen: 'Deleted',
    none: 'No deleted shops.',
    noneMatch: 'No deleted shops match.',
    count: (n: number) => `${n} deleted ${n === 1 ? 'shop' : 'shops'}`,
    prev: 'Previous',
    next: 'Next',
    page: (cur: number, total: number) => `Page ${cur} of ${total}`,
  },

  ordersList: {
    searchPlaceholder: 'Search orders',
    statusLabel: 'Order status',
    anyStatus: 'Any status',
    colOrder: 'Order',
    colShop: 'Shop',
    colAmount: 'Amount',
    colStatus: 'Status',
    colWhen: 'Placed',
    none: 'No orders match.',
    count: (n: number) => `${n.toLocaleString()} ${n === 1 ? 'order' : 'orders'}`,
    titleAll: 'All orders',
    titlePeriod: (label: string) => `Orders · ${label}`,
  },

  customersList: {
    searchPlaceholder: 'Search shops',
    none: 'No shops match.',
    count: (n: number) => `${n.toLocaleString()} ${n === 1 ? 'shop' : 'shops'}`,
    customerTotal: (n: number) => `${n.toLocaleString()} ${n === 1 ? 'customer' : 'customers'}`,
    colShop: 'Shop',
    colCustomers: 'Customers',
  },

  ownersList: {
    searchPlaceholder: 'Search owners',
    none: 'No owners match.',
    count: (n: number) => `${n.toLocaleString()} ${n === 1 ? 'owner' : 'owners'}`,
    colOwner: 'Owner',
    colEmail: 'Email',
    colShops: 'Shops',
    colSignedUp: 'Signed up',
    shopCount: (n: number) => `${n.toLocaleString()} ${n === 1 ? 'shop' : 'shops'}`,
  },

  recentActions: {
    title: 'Recent actions',
    none: 'No admin activity yet.',
    viewAll: 'View all',
  },

  loadError: 'Could not load the dashboard.',
  loading: 'Loading…',
} as const;

/** Words we never want to see in a label or note, because people do not talk that way. */
export const BANNED_JARGON = ['distinct', 'snapshot', 'cohort', 'funnel', 'range', 'flags'];
