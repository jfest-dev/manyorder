package com.manyorder.api.domain.admin;

import java.time.LocalDateTime;

/** One row of the admin owners list: a merchant account with how many live shops it runs
 *  and when it signed up. Account-level only: name, email, shop count and signup date,
 *  never a phone number. Projected straight from a grouped query. */
public interface AdminOwnerRow {
    Long getUserId();
    String getName();
    String getEmail();
    long getShopCount();
    LocalDateTime getSignedUpAt();
}
