package com.manyorder.api.domain.storefront;

import java.math.BigDecimal;
import java.util.List;

/**
 * Deliberately minimal, privacy-safe view of a checkout for the public tracking page.
 * Carries only what a customer needs to see their order status, plus the store's public
 * name and slug (both already visible in the shop URL) so the page can link back to the
 * shop. It never includes the customer's name, phone, email or delivery address.
 */
public record TrackingResponse(
        String storeName,
        /** The store's public URL slug, so the tracking page can link back to the shop. */
        String storeSlug,
        String currency,
        /** The store's public contact number for a WhatsApp handoff; null if none set. */
        String storePhone,
        String orderType,          // fulfilment type: PICKUP | DELIVERY
        String notes,              // the order's own notes to the store
        List<Long> orderNumbers,
        BigDecimal subtotal,
        BigDecimal deliveryFee,
        /** True when a delivery fee is still unresolved, so the total is an estimate. */
        boolean deliveryFeePending,
        BigDecimal discount,
        BigDecimal total,
        List<TrackedOrder> orders) {

    public record TrackedOrder(Long orderNumber, String kind, String status, String paymentStatus, List<Item> items) {}

    public record Item(String name, int quantity, BigDecimal unitPrice, BigDecimal lineSubtotal,
                       List<Modifier> modifiers, String notes) {}

    public record Modifier(String groupName, String optionName, BigDecimal priceDelta) {}
}
