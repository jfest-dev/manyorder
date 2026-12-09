package com.manyorder.api.domain.admin;

/** The admin's decision on a follow-up item. SNOOZED hides it until a date; DONE closes the
 *  item for that stage. No other state is stored: the stage and waiting days are recomputed. */
public enum FollowupStatus {
    SNOOZED,
    DONE
}
