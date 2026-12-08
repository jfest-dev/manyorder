package com.manyorder.api.domain.order;

import java.math.BigDecimal;

/** Recorded revenue for one merchant, grouped in the database: the merchant id and the sum
 *  of its completed and delivered order totals. Lets the admin list rank by sales and show a
 *  sales figure without a query per shop. */
public interface MerchantRevenueRow {
    Long getId();
    BigDecimal getTotal();
}
