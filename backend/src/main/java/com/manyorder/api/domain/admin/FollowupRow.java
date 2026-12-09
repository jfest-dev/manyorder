package com.manyorder.api.domain.admin;

/**
 * One follow-up item for the admin list and the dashboard top-5. Everything here is recomputed
 * each request. The phone is included only so the dialog can open WhatsApp; it is admin-only,
 * like the rest of this endpoint. For the orders-waiting alert the subject is the shop, and the
 * owner fields describe that shop's owner.
 */
public record FollowupRow(
        String subjectType,     // "owner" or "shop"
        Long subjectId,         // owner user id, or shop id for orders_waiting
        Long ownerUserId,       // the owner, for opening WhatsApp or email
        String name,
        String email,
        String phone,
        Long shopId,            // the shop to open, or null when none
        String shopName,
        String stage,           // the stage key
        long waitingDays,
        String lastContactAt,   // ISO, or null when never contacted
        boolean emailConfirmed,
        String signedUpAt,      // ISO
        String decisionStatus,  // "snoozed", "done", or null (open)
        String snoozedUntil,    // ISO, only for a snoozed item
        String decidedAt) {     // ISO, when the snooze or done was recorded
}
