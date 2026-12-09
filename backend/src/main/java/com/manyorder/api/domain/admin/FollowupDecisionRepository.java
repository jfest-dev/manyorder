package com.manyorder.api.domain.admin;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

/** Store of follow-up decisions. The whole (small) set is loaded once per request and applied
 *  in memory, so a decision never needs a per-item query. */
public interface FollowupDecisionRepository extends JpaRepository<FollowupDecision, Long> {

    Optional<FollowupDecision> findBySubjectTypeAndSubjectIdAndStage(
            FollowupSubjectType subjectType, Long subjectId, String stage);

    List<FollowupDecision> findByStatus(FollowupStatus status);
}
