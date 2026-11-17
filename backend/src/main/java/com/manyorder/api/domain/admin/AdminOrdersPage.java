package com.manyorder.api.domain.admin;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

/**
 * One page of the admin cross-store orders list. Each row carries only what the list
 * shows: the order number, its store, when it was placed, the amount, the currency and
 * the status. No customer name, phone or address is included.
 */
public record AdminOrdersPage(
        List<Row> content,
        long totalElements,
        int totalPages,
        int page) {

    public record Row(
            Long id,
            Long shopId,
            String shopName,
            LocalDateTime at,
            BigDecimal amount,
            String currency,
            String status) {
    }
}
