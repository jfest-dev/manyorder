package com.manyorder.api.domain.admin;

import java.time.LocalDateTime;

/**
 * One owner (role MERCHANT) with the aggregates the follow-up stages need, all over their
 * non-deleted (not archived) shops, so a person with two shops is read once at their most
 * advanced state. firstShopAt/firstProductAt/firstOrderAt/lastOrderAt are null when there is
 * none; booleans are derived from them. No phone here (it is loaded only for the dialog).
 */
public interface FollowupOwnerRow {
    Long getUserId();
    String getName();
    String getEmail();
    String getPhone();
    LocalDateTime getSignedUpAt();
    boolean getVerified();
    long getShopsTotal();
    long getShopsLive();
    LocalDateTime getFirstShopAt();
    LocalDateTime getFirstProductAt();
    LocalDateTime getFirstOrderAt();
    LocalDateTime getLastOrderAt();
}
