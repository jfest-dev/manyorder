package com.manyorder.api.domain.admin;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

public interface AdminAuditLogRepository extends JpaRepository<AdminAuditLog, Long> {

    /** Most-recent-first, for an admin activity feed. */
    List<AdminAuditLog> findAllByOrderByCreatedAtDesc();

    /** The latest admin actions across all stores, for the Overview. */
    List<AdminAuditLog> findTop5ByOrderByCreatedAtDesc();

    /** Most-recent-first, limited to one store's actions. */
    List<AdminAuditLog> findByMerchantIdOrderByCreatedAtDesc(Long merchantId);

    /** The latest actions for one store, for the store-detail "recent activity". */
    List<AdminAuditLog> findTop20ByMerchantIdOrderByCreatedAtDesc(Long merchantId);

    /** The latest entry of one action for one store (rate limit + "Reminded ago"). */
    java.util.Optional<AdminAuditLog> findTop1ByMerchantIdAndActionOrderByCreatedAtDesc(Long merchantId, String action);

    /** The latest entry of one action against one target (rate limit for a person with no
     *  store, keyed on the user id rather than a store). */
    java.util.Optional<AdminAuditLog> findTop1ByTargetTypeAndTargetIdAndActionOrderByCreatedAtDesc(
            String targetType, Long targetId, String action);

    /** Latest createdAt of one action per store, over a set of stores (for the dashboard
     *  rows). Returns [merchantId, maxCreatedAt]. */
    @org.springframework.data.jpa.repository.Query("SELECT a.merchantId, MAX(a.createdAt) FROM AdminAuditLog a "
            + "WHERE a.action = :action AND a.merchantId IN :ids GROUP BY a.merchantId")
    List<Object[]> latestByMerchantIdInAndAction(@org.springframework.data.repository.query.Param("ids") List<Long> ids,
                                                 @org.springframework.data.repository.query.Param("action") String action);

    /** Latest createdAt of any of the given actions per store (for follow-up "Last contact").
     *  Returns [merchantId, maxCreatedAt]. */
    @org.springframework.data.jpa.repository.Query("SELECT a.merchantId, MAX(a.createdAt) FROM AdminAuditLog a "
            + "WHERE a.action IN :actions AND a.merchantId IS NOT NULL GROUP BY a.merchantId")
    List<Object[]> latestByActionsPerMerchant(@org.springframework.data.repository.query.Param("actions") List<String> actions);

    /** Latest createdAt of any of the given actions per user target (for follow-up "Last
     *  contact" on a person keyed by user id). Returns [targetId, maxCreatedAt]. */
    @org.springframework.data.jpa.repository.Query("SELECT a.targetId, MAX(a.createdAt) FROM AdminAuditLog a "
            + "WHERE a.action IN :actions AND a.targetType = 'USER' AND a.targetId IS NOT NULL GROUP BY a.targetId")
    List<Object[]> latestByActionsPerUserTarget(@org.springframework.data.repository.query.Param("actions") List<String> actions);
}
