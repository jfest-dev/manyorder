package com.manyorder.api.domain.admin;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

/**
 * The redesigned admin dashboard, in plain sections: what happened in the chosen dates,
 * what needs action right now, where people drop off, and the right-now snapshot. Every
 * number can point at the store or person behind it. The admin stays read-only.
 *
 * <p>Date-range sections carry the previous equal-length period for the up/down arrows.
 * The right-now section ignores the dates. "More details" (the technical breakdowns)
 * stays on the existing analytics endpoint.
 */
public record AdminDashboardResponse(
        Window window,
        Happened happened,
        // needsAction and dropOff are replaced by followups ("Owners who need help"). They are
        // kept here as empty lists only so a browser still holding the old frontend bundle does
        // not crash in the minutes after the backend deploys; a later cleanup removes them.
        List<ActionItem> needsAction,
        List<DropStep> dropOff,
        FollowupSummary followups,
        RightNow rightNow,
        // A read-only daily series for the Overview chart: one point per Singapore calendar day
        // in the selected window, with the orders and merchant sign-ups counted exactly as the
        // "Orders" and "Signed up" tiles count them. Empty when the window spans more than 400
        // days (like the analytics byDay series), so the payload never grows without bound.
        List<DailyPoint> daily,
        Map<String, Long> timingsMs) {

    /** The resolved date range, echoed back (dates are Singapore calendar days). */
    public record Window(String range, String fromDate, String toDate, String fromUtc, String toUtc,
                         String previousFromUtc, String previousToUtc) {}

    /** One day of the Overview chart: the SGT calendar date (YYYY-MM-DD) and that day's order
     *  and merchant sign-up counts. */
    public record DailyPoint(String date, long orders, long signUps) {}

    /** A current value with the previous period's value for an up/down arrow (previous is
     *  null only when there is no comparable previous period). */
    public record Trend(long current, Long previous) {}

    public record CurrencySales(String currency, BigDecimal value, BigDecimal previousValue) {}

    /** One store in the "what happened" table. */
    public record StoreRow(Long id, String name, String slug, String currency, long orders,
                           BigDecimal sales, String lastOrderAt) {}

    /** One recent order in the "latest orders" list. */
    public record OrderRow(Long id, Long storeId, String storeName, String at, BigDecimal amount,
                           String currency, String status) {}

    public record Happened(
            Trend orders,
            List<CurrencySales> sales,
            Trend signUps,
            Trend signIns,
            List<StoreRow> stores,
            List<OrderRow> latestOrders,
            SignedUpList signedUpList) {}

    /** One person who signed up in the range: their name, email (already shown elsewhere in
     *  the admin console), their earliest shop if they have one (id and name, both null when
     *  none), and when they signed up. No phone. */
    public record SignedUpRow(Long userId, String name, String email, Long shopId, String shopName,
                              String signedUpAt) {}

    /** The people who signed up in the range: the true total, and the newest rows (capped). */
    public record SignedUpList(long total, List<SignedUpRow> rows) {}

    /** One row in "needs your action": the rule {@code kind} (whose plain-words problem and
     *  action live in the frontend strings file) and the store or person it names. */
    /** ownerEmail/ownerPhone are the store owner's contact for the reminder buttons
     *  (null for a row with no store); lastRemindedAt is the ISO time of the last
     *  owner reminder for this store, from the audit log (null if never). */
    public record ActionItem(String kind, String name, Long storeId, Long userId,
                             String ownerEmail, String ownerPhone, Boolean ownerEmailVerified, String lastRemindedAt) {
        public ActionItem(String kind, String name, Long storeId, Long userId) {
            this(kind, name, storeId, userId, null, null, null, null);
        }
    }

    /** One funnel step: how many reached it, and (where it is not the last step) the stores or
     *  people who got this far but no further. */
    public record DropStep(String step, long count, List<Entity> stuck) {}

    public record Entity(String kind, Long id, String name) {}

    /** The right-now snapshot (ignores the dates). */
    /** Each count carries the names behind it (capped) so a tile can open a list. */
    public record RightNow(long activeStores, long suspendedStores, long protectedStores,
                           long ownersActive7Days, long ownersActive30Days,
                           List<Entity> activeStoreList, List<Entity> suspendedStoreList,
                           List<Entity> protectedStoreList, List<Entity> ownersActive7List,
                           List<Entity> ownersActive30List) {}
}
