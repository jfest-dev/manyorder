// The payment option labels a store can offer, by display currency. Mirrors the
// backend PaymentOptions source of truth. Labels only, no payment integration.
// Used for the merchant manual-order list and as the checkout fallback when an
// older store response carries no effective lists.

export const PAYMENT_OPTIONS_SGD = ['PayNow', 'Cash', 'Bank Transfer'];
export const PAYMENT_OPTIONS_IDR = ['QRIS', 'Bank Transfer', 'E-wallet', 'Cash'];

/** The today's fixed list, used only as a fallback when a store response has no lists. */
export const FALLBACK_PAYMENT_OPTIONS = PAYMENT_OPTIONS_SGD;

/** The full option set for a store currency (SGD is the default). */
export function paymentOptionsForCurrency(currency: string | null | undefined): string[] {
  return (currency || '').toUpperCase() === 'IDR' ? PAYMENT_OPTIONS_IDR : PAYMENT_OPTIONS_SGD;
}
