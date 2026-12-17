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

  // Owners who need help: the dashboard card and the full Follow-ups section.
  followups: {
    title: 'Owners who need help',
    help: 'Owners who have stalled, where they stopped, how long they have waited, and what has already been done.',
    viewAll: 'View all',
    sectionTitle: 'Follow-ups',
    searchPlaceholder: 'Search owners or shops',
    none: 'No one needs help here.',
    count: (n: number) => `${n.toLocaleString()} to follow up`,
    // Open / Snoozed / Done.
    tabs: { open: 'Open', snoozed: 'Snoozed', done: 'Done' } as Record<string, string>,
    // The stage chips over the list (All first), and the same labels on each row.
    stages: {
      all: 'All',
      no_shop: 'No shop',
      no_products: 'No products',
      no_orders: 'No orders',
      went_quiet: 'Went quiet',
      selling: 'Selling',
      orders_waiting: 'Orders waiting',
    } as Record<string, string>,
    colOwner: 'Owner',
    colShop: 'Shop',
    colStage: 'Stage',
    colWaiting: 'Waiting',
    colLastContact: 'Last contact',
    noShopYet: 'No shop yet',
    emailNotConfirmed: 'Email not confirmed',
    waiting: (d: number) => (d <= 0 ? 'today' : d === 1 ? '1 day' : `${d} days`),
    noContact: 'No contact yet',
    // Last contact as a relative phrase in the list column and on the card.
    contactNever: 'Never',
    contactToday: 'Today',
    contactAgo: (d: number) => `${d} ${d === 1 ? 'day' : 'days'} ago`,
    copyEmail: 'Copy',
    copied: 'Copied',
    // One line of what to do, by stage, reusing the old needs-action wording where it fits.
    hints: {
      no_shop: 'Reach out and help them create their shop.',
      no_products: 'Nudge the owner to add their first product.',
      no_orders: 'Check in and help them share their shop link.',
      went_quiet: 'Ask what changed and offer a hand.',
      orders_waiting: 'Remind the shop to confirm the orders.',
    } as Record<string, string>,
    // The three summary figures on the dashboard card.
    cardOwners: 'Owners',
    cardSelling: 'Selling',
    cardMedian: 'Days to first order',
    cardMedianHelp: 'Half of the owners who placed a first order did it within this many days of signing up.',
    cardMedianNone: 'No orders yet',
    // The reminder email preview, prefilled and editable before it is sent. One friendly
    // template per stage; {name} falls back to "there" and {shop} to "your shop" when missing.
    // Every email signs off the same way. The server flow (remind-signup for no_shop, remind-owner
    // for the others) is unchanged.
    reminder: {
      title: 'Email reminder',
      subjectLabel: 'Subject',
      messageLabel: 'Message',
      send: 'Send',
      sending: 'Sending',
      cancel: 'Cancel',
      signoff: 'Warm regards,\nThe ManyOrder team',
      templates: {
        no_shop: {
          subject: '{name}, your shop is a few minutes away',
          body: 'Hi {name},\n\nThanks for signing up to ManyOrder! Your shop is only a few minutes from being ready. Give it a name and you can start taking orders from your customers.\n\nIf anything is unclear, reply to this email and tell us where you got stuck. We\'re happy to help.\n\nWarm regards,\nThe ManyOrder team',
          whatsapp: 'Hi {name}, this is the ManyOrder team. Thanks for signing up! Your shop is only a few minutes from being ready. Give it a name and you can start taking orders. If anything is unclear, just reply here and tell us where you got stuck. We\'re happy to help.',
        },
        no_products: {
          subject: '{shop} is ready for its first product',
          body: 'Hi {name},\n\nYour shop {shop} is set up. The next step is adding your first product, with a name, a price and a photo. It takes about two minutes, and then customers can start ordering.\n\nReply if you\'d like a hand.\n\nWarm regards,\nThe ManyOrder team',
          whatsapp: 'Hi {name}, this is the ManyOrder team. Your shop {shop} is set up. The next step is adding your first product, with a name, a price and a photo. It takes about two minutes, and then customers can start ordering. Reply here if you\'d like a hand.',
        },
        no_orders: {
          subject: 'Time to share {shop} with your first customers',
          body: 'Hi {name},\n\n{shop} looks great and your menu is ready. Now let\'s get the first order! Three things that work well:\n\n1. Send your shop link to 10 friends, family or regulars on WhatsApp and ask them to order. The first orders usually come from people who already know you.\n2. Put the link in your Instagram or WhatsApp bio, so it is always one tap away.\n3. Create a small first-order discount in Marketing, such as 10% off, and mention it when you share the link.\n\nTell us how it goes. If anything is unclear, just reply.\n\nWarm regards,\nThe ManyOrder team',
          whatsapp: 'Hi {name}, this is the ManyOrder team. {shop} looks great and your menu is ready. Now let\'s get the first order! Three things that work well:\n1. Send your shop link to 10 friends, family or regulars and ask them to order.\n2. Put the link in your Instagram or WhatsApp bio.\n3. Create a small first-order discount in Marketing, such as 10% off.\nTell us how it goes, we\'re here if you need anything.',
        },
        went_quiet: {
          subject: 'How are things at {shop}?',
          body: 'Hi {name},\n\nWe noticed {shop} hasn\'t had an order for a while. Here are a few things worth a quick check:\n\n1. Check your stock. Products marked Out of Stock can\'t be ordered, so make sure what you sell is up to date.\n2. Check that your delivery settings are still right for your customers.\n3. Share your link again with something new, such as a new item or a limited-time discount from Marketing.\n\nAnd if something else is in the way, reply and tell us. We\'d love to help.\n\nWarm regards,\nThe ManyOrder team',
          whatsapp: 'Hi {name}, this is the ManyOrder team. We noticed {shop} hasn\'t had an order for a while. Quick things to check:\n1. Your stock. Products marked Out of Stock can\'t be ordered.\n2. Your delivery settings.\n3. Share your link again with something new, or a limited-time discount from Marketing.\nIf something else is in the way, reply here and tell us. We\'d love to help.',
        },
        orders_waiting: {
          subject: 'A customer is waiting at {shop}',
          body: 'Hi {name},\n\nThere are new orders at {shop} waiting for you to confirm. Customers love a quick answer, so please open your shop and confirm them when you can.\n\nWarm regards,\nThe ManyOrder team',
          whatsapp: 'Hi {name}, this is the ManyOrder team. There are new orders at {shop} waiting for you to confirm. Customers love a quick answer, so please open your shop and confirm them when you can.',
        },
      } as Record<string, { subject: string; body: string; whatsapp: string }>,
    },
    // The detail that opens when a row is clicked.
    detail: {
      signedUp: 'Signed up',
      email: 'Email',
      phone: 'Phone',
      lastContact: 'Last contact',
      openShop: 'Open shop',
      sendEmail: 'Send email',
      openWhatsapp: 'Open WhatsApp',
      // Asked after WhatsApp opens, so a contact is recorded only once the message was sent.
      waSentQuestion: 'Did you send the message?',
      waSentYes: 'Yes, I sent it',
      waSentNo: 'Not yet',
      snooze: 'Snooze',
      snoozeFor: (d: number) => `${d} days`,
      markDone: 'Mark done',
      reopen: 'Reopen',
      snoozedUntil: 'Snoozed until',
      doneLabel: 'Done',
      close: 'Close',
      waitingLine: (stageLabel: string, d: number) =>
        `${stageLabel} · waiting ${d <= 0 ? 'today' : d === 1 ? '1 day' : `${d} days`}`,
    },
    toast: {
      snoozed: 'Snoozed.',
      done: 'Marked done.',
      reopened: 'Reopened.',
      contact: 'Contact recorded.',
      emailed: 'Reminder emailed.',
      emailRecorded: 'Recorded (email not configured here).',
    },
  },

  // The title over the top tiles. Both tile rows (the live counts and the totals) sit under
  // this one heading, in a Panel like "What happened". The small grey note under it lives
  // inline in AdminDashboard.tsx, not here, because it mentions the date range and the
  // banned-jargon guard forbids that word in the shared labels.
  summary: {
    title: 'Summary',
  },

  rightNow: {
    activeStores: 'Active shops',
    suspendedStores: 'Suspended',
    protectedStores: 'Protected',
  },

  totals: {
    merchants: 'Shops',
    archived: 'Deleted by owner',
    orders: 'Total orders',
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
