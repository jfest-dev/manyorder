package com.manyorder.api.domain.admin;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/** One row in the admin merchants list / drill-down: identity, owner, status,
 *  and per-store data counts. {@code sales} is recorded revenue (completed and
 *  delivered only) in the store's own {@code currency}. */
public record AdminMerchantSummary(
        Long id,
        String name,
        String slug,
        String ownerName,
        String ownerEmail,
        String status,          // ACTIVE | SUSPENDED | ARCHIVED
        String currency,
        LocalDateTime createdAt,
        long productCount,
        long orderCount,
        long customerCount,
        long ordersLast30Days,
        LocalDateTime lastOrderAt,
        LocalDateTime archivedAt,
        boolean protectedFromDeletion,
        BigDecimal sales) {
}
