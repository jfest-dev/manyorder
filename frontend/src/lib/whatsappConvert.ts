/**
 * One-shot handoff for "Make order": the WhatsApp requests list stashes the request's
 * details here and navigates to the Add-order screen, which reads them once on mount
 * and switches its save to the convert endpoint. Navigation in this app is by string
 * key and carries no params, so this module-level holder bridges the two screens. It
 * is intentionally not persisted — a reload drops a half-started conversion.
 */
export interface ConvertPrefill {
  requestId: number;
  storeId: number;
  refCode: string;
  /** The customer's original items text, shown as a reminder while making the order. */
  originalSnapshot: string;
  customerName: string;
  phone: string;
  orderType: 'PICKUP' | 'DELIVERY';
  deliveryAddress?: string;
  notes?: string;
  items: { productId: number; quantity: number; modifierOptionIds?: number[] }[];
}

let pending: ConvertPrefill | null = null;

export function setPendingConvert(p: ConvertPrefill): void { pending = p; }

/** Read and clear the pending prefill (so it applies exactly once). */
export function takePendingConvert(): ConvertPrefill | null {
  const p = pending;
  pending = null;
  return p;
}
