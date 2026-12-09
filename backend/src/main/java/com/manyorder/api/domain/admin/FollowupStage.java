package com.manyorder.api.domain.admin;

/**
 * The stage an owner (or a shop, for the orders-waiting alert) sits at in the "Owners who
 * need help" panel. Stages are mutually exclusive and computed live, never stored. The wire
 * key is the lower-case name the frontend uses.
 */
public enum FollowupStage {
    NO_SHOP("no_shop"),
    NO_PRODUCTS("no_products"),
    NO_ORDERS("no_orders"),
    WENT_QUIET("went_quiet"),
    SELLING("selling"),
    ORDERS_WAITING("orders_waiting");

    private final String key;

    FollowupStage(String key) { this.key = key; }

    public String key() { return key; }

    /** The stage for a wire key, or null when it matches none. */
    public static FollowupStage fromKey(String key) {
        if (key == null) return null;
        for (FollowupStage s : values()) if (s.key.equals(key)) return s;
        return null;
    }
}
