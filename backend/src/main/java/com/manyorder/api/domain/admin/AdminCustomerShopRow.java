package com.manyorder.api.domain.admin;

/** One row of the admin customers list: a shop and how many customers it holds.
 *  Deliberately a shop-level aggregate only — never an individual customer's name,
 *  phone or email. Projected straight from a grouped query. */
public interface AdminCustomerShopRow {
    Long getId();
    String getName();
    long getCustomerCount();
}
