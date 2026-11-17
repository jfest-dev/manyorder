package com.manyorder.api.domain.admin;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

/**
 * One page of the admin cross-store orders list. Each row carries only what the list
 * shows: the order number, its store, when it was placed, the amount, the currency and
 * the status. No customer name, phone or address is included.
 *
 * <p>{@code statusCounts} maps each order status to how many orders hold it within the
 * current date range and search term (ignoring the status selection), so the status
 * filter can show a count beside each option.
 */
public record AdminOrdersPage(
        List<Row> content,
        long totalElements,
        int totalPages,
        int page,
        Map<String, Long> statusCounts) {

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
