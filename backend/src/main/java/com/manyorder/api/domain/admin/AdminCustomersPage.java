package com.manyorder.api.domain.admin;

import java.util.List;

/**
 * One page of the admin customers list: shops with how many customers each holds, and
 * nothing about individual customers. Paged in the database so it never loads every shop.
 */
public record AdminCustomersPage(
        List<Row> content,
        long totalElements,
        int totalPages,
        int page,
        long totalCustomers) {

    public record Row(Long shopId, String shopName, long customerCount) {
    }
}
