package com.manyorder.api.domain.admin;

import java.time.LocalDateTime;
import java.util.List;

/**
 * One page of the admin owners list: merchant accounts with how many live shops each runs
 * and when they signed up. Paged in the database so it never loads every account. Never
 * carries a phone number. With no search its total equals the Owners tile count.
 */
public record AdminOwnersPage(
        List<Row> content,
        long totalElements,
        int totalPages,
        int page) {

    public record Row(Long userId, String name, String email, long shopCount, LocalDateTime signedUpAt) {
    }
}
