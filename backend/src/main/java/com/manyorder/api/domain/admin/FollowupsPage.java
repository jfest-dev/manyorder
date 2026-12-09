package com.manyorder.api.domain.admin;

import java.util.List;
import java.util.Map;

/**
 * One page of the follow-up list. stageCounts and tabCounts are computed from the same data as
 * the rows, so a chip or tab count always equals the list it opens. stageCounts holds one entry
 * per stage plus "all" (the whole selected tab), scoped to the current tab and search. tabCounts
 * holds open, snoozed and done for the current search, so the tab badges stay truthful.
 */
public record FollowupsPage(
        Map<String, Long> stageCounts,
        Map<String, Long> tabCounts,
        List<FollowupRow> content,
        long totalElements,
        int totalPages,
        int page) {
}
