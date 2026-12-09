package com.manyorder.api.domain.admin;

import java.util.List;
import java.util.Map;

/**
 * The dashboard card summary for "Owners who need help". stageCounts and tabCounts are the open
 * counts for the chips and tabs (one entry per stage plus "all"), the same numbers the full list
 * returns, so the card and the section agree. selling and totalOwners describe everyone; the
 * median is the days from sign-up to first order for owners who signed up in the selected range
 * and got one, or null when none did. top is the oldest-waiting open items for the card.
 */
public record FollowupSummary(
        Map<String, Long> stageCounts,
        Map<String, Long> tabCounts,
        long selling,
        long totalOwners,
        Long medianDaysToFirstOrder,
        List<FollowupRow> top) {
}
