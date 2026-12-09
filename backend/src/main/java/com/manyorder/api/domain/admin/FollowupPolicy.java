package com.manyorder.api.domain.admin;

import java.util.List;

/**
 * Every threshold the follow-up panel uses, in one place. An owner only appears in a stage
 * once they have waited at least this many days, so a brand-new sign-up is not nagged on day
 * one. The order-waiting alert keeps the existing pending-order rule.
 */
public final class FollowupPolicy {

    private FollowupPolicy() {}

    /** No shop yet: appears this many days after sign-up. */
    public static final int NO_SHOP_AFTER_DAYS = 2;
    /** A shop but no product: appears this many days after the first shop was created. */
    public static final int NO_PRODUCTS_AFTER_DAYS = 3;
    /** A product but no order ever: appears this many days after the first product was added. */
    public static final int NO_ORDERS_AFTER_DAYS = 7;
    /** Had an order but none within this many days counts as gone quiet (otherwise selling). */
    public static final int QUIET_AFTER_DAYS = 14;
    /** A pending order older than this many hours is waiting for the merchant. */
    public static final int ORDER_WAITING_HOURS = 6;

    /** The only snooze lengths offered. */
    public static final List<Integer> SNOOZE_DAYS = List.of(3, 7, 30);

    /** The appears-after threshold in days for an owner stage (0 when the stage has none). */
    public static int appearsAfterDays(FollowupStage stage) {
        return switch (stage) {
            case NO_SHOP -> NO_SHOP_AFTER_DAYS;
            case NO_PRODUCTS -> NO_PRODUCTS_AFTER_DAYS;
            case NO_ORDERS -> NO_ORDERS_AFTER_DAYS;
            default -> 0; // went_quiet is already past the quiet window; selling never shows
        };
    }
}
