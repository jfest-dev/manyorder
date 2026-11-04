package com.manyorder.api.domain.whatsapprequest;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

/** Seller-facing view of one WhatsApp request. {@code items} are the structured lines
 *  (for "Make order"); {@code itemsSnapshot} is the human text (for display/provenance). */
public record WhatsappRequestResponse(
        Long id,
        String refCode,
        String customerName,
        String customerPhone,
        String orderType,
        String address,
        String notes,
        String itemsSnapshot,
        List<WhatsappRequestItem> items,
        BigDecimal total,
        String currency,
        String status,
        LocalDateTime createdAt,
        Long convertedOrderId) {

    public static WhatsappRequestResponse of(WhatsappRequest r, List<WhatsappRequestItem> items) {
        return new WhatsappRequestResponse(
                r.getId(), r.getRefCode(), r.getCustomerName(), r.getCustomerPhone(),
                r.getOrderType() == null ? null : r.getOrderType().name(),
                r.getAddress(), r.getNotes(), r.getItemsSnapshot(), items, r.getTotal(), r.getCurrency(),
                r.getStatus().name(), r.getCreatedAt(), r.getConvertedOrderId());
    }
}
