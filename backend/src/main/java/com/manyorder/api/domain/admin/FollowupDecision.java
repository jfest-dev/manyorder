package com.manyorder.api.domain.admin;

import java.time.LocalDateTime;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

/**
 * An admin's decision on one follow-up item: snooze it until a date, or mark it done. This is
 * the only follow-up state ever stored. Stage, waiting days and counts are recomputed on every
 * request, so a decision is keyed by subject and stage and simply stops applying once the owner
 * moves to a different stage. New table, additive: it changes no existing table.
 */
@Entity
@Table(name = "followup_decision",
       uniqueConstraints = @UniqueConstraint(name = "uq_followup_subject_stage",
               columnNames = {"subject_type", "subject_id", "stage"}))
public class FollowupDecision {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Enumerated(EnumType.STRING)
    @Column(name = "subject_type", nullable = false, length = 16)
    private FollowupSubjectType subjectType;

    @Column(name = "subject_id", nullable = false)
    private Long subjectId;

    /** The stage key this decision applies to (for example no_products). */
    @Column(nullable = false, length = 32)
    private String stage;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private FollowupStatus status;

    /** When a snooze ends; null for a DONE decision. */
    @Column(name = "snoozed_until")
    private LocalDateTime snoozedUntil;

    /** The admin who made the decision (snapshot id, not a FK). */
    @Column(name = "admin_id", nullable = false)
    private Long adminId;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    protected FollowupDecision() {}

    public FollowupDecision(FollowupSubjectType subjectType, Long subjectId, String stage,
                            FollowupStatus status, LocalDateTime snoozedUntil, Long adminId) {
        this.subjectType = subjectType;
        this.subjectId = subjectId;
        this.stage = stage;
        this.status = status;
        this.snoozedUntil = snoozedUntil;
        this.adminId = adminId;
        this.createdAt = LocalDateTime.now();
        this.updatedAt = this.createdAt;
    }

    public void update(FollowupStatus status, LocalDateTime snoozedUntil, Long adminId) {
        this.status = status;
        this.snoozedUntil = snoozedUntil;
        this.adminId = adminId;
        this.updatedAt = LocalDateTime.now();
    }

    public Long getId() { return id; }
    public FollowupSubjectType getSubjectType() { return subjectType; }
    public Long getSubjectId() { return subjectId; }
    public String getStage() { return stage; }
    public FollowupStatus getStatus() { return status; }
    public LocalDateTime getSnoozedUntil() { return snoozedUntil; }
    public Long getAdminId() { return adminId; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public LocalDateTime getUpdatedAt() { return updatedAt; }
}
