package com.manyorder.api.domain.user;

import java.time.LocalDateTime;
import java.util.Optional;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
// UserRole is in this same package.

public interface UserRepository extends JpaRepository<User, Long> {
    Optional<User> findByEmail(String email);

    /**
     * Load the account with its {@code staffStore} eagerly fetched. Used by the auth
     * filter so the resolved user can be reused for the whole request (including its
     * store association) without a second query or a lazy-load outside the session.
     */
    @EntityGraph(attributePaths = "staffStore")
    Optional<User> findWithStaffStoreByEmail(String email);

    boolean existsByEmail(String email);
    /** The platform admin, if one exists (there is at most one). */
    Optional<User> findFirstByRole(UserRole role);

    /** How many accounts hold a given role (the Owners tile counts MERCHANT accounts). */
    long countByRole(UserRole role);

    /** Stamp the account's last successful sign-in without loading the row (a targeted
     *  update, used by the best-effort post-sign-in recorder). */
    @org.springframework.data.jpa.repository.Modifying
    @Query("UPDATE User u SET u.lastLoginAt = :at WHERE u.id = :id")
    void updateLastLoginAt(@Param("id") Long id, @Param("at") LocalDateTime at);

    // --- Admin analytics funnel: the cohort of accounts that signed up within a
    //     half-open [from, to) range, and current-state counts for each later step. ---

    /** Accounts of a role created within the range (the funnel cohort / "signed up"). */
    long countByRoleAndCreatedAtGreaterThanEqualAndCreatedAtLessThan(UserRole role, LocalDateTime from, LocalDateTime to);

    /** Of the cohort, those whose account is now verified. */
    long countByRoleAndVerifiedTrueAndCreatedAtGreaterThanEqualAndCreatedAtLessThan(UserRole role, LocalDateTime from, LocalDateTime to);

    /** Of the cohort, those who own at least one store. */
    @Query("""
            SELECT COUNT(u) FROM User u
            WHERE u.role = :role AND u.createdAt >= :from AND u.createdAt < :to
              AND EXISTS (SELECT 1 FROM Merchant m WHERE m.owner = u)
            """)
    long countCohortWithStore(@Param("role") UserRole role, @Param("from") LocalDateTime from, @Param("to") LocalDateTime to);

    /** Of the cohort, those who own a store that has at least one product. */
    @Query("""
            SELECT COUNT(u) FROM User u
            WHERE u.role = :role AND u.createdAt >= :from AND u.createdAt < :to
              AND EXISTS (SELECT 1 FROM Merchant m WHERE m.owner = u
                          AND EXISTS (SELECT 1 FROM Product p WHERE p.merchant = m))
            """)
    long countCohortWithProduct(@Param("role") UserRole role, @Param("from") LocalDateTime from, @Param("to") LocalDateTime to);

    /** Of the cohort, those who own a store that has at least one order. */
    @Query("""
            SELECT COUNT(u) FROM User u
            WHERE u.role = :role AND u.createdAt >= :from AND u.createdAt < :to
              AND EXISTS (SELECT 1 FROM Merchant m WHERE m.owner = u
                          AND EXISTS (SELECT 1 FROM Order o WHERE o.merchant = m))
            """)
    long countCohortWithOrder(@Param("role") UserRole role, @Param("from") LocalDateTime from, @Param("to") LocalDateTime to);

    // --- Admin dashboard: named lists for the "needs action" rows and the drop-off drill-down. ---

    /** Merchant accounts created before the cutoff that still have no store (the person
     *  signed up but never opened a shop). */
    @Query("""
            SELECT u.id AS id, u.fullName AS name FROM User u
            WHERE u.role = :role AND u.createdAt < :cutoff
              AND NOT EXISTS (SELECT 1 FROM Merchant m WHERE m.owner = u)
            ORDER BY u.createdAt
            """)
    java.util.List<com.manyorder.api.domain.admin.NamedRef> findMerchantsWithNoStoreBefore(
            @Param("role") UserRole role, @Param("cutoff") LocalDateTime cutoff, org.springframework.data.domain.Pageable pageable);

    /** Same rows as {@link #findMerchantsWithNoStoreBefore}, but the full user so the admin
     *  can show the person's email, whether it is verified, and any phone on file. */
    @Query("""
            SELECT u FROM User u
            WHERE u.role = :role AND u.createdAt < :cutoff
              AND NOT EXISTS (SELECT 1 FROM Merchant m WHERE m.owner = u)
            ORDER BY u.createdAt
            """)
    java.util.List<User> findUsersWithNoStoreBefore(
            @Param("role") UserRole role, @Param("cutoff") LocalDateTime cutoff, org.springframework.data.domain.Pageable pageable);

    /** Cohort members (signed up in range) who have not verified their email yet. */
    @Query("""
            SELECT u.id AS id, u.fullName AS name FROM User u
            WHERE u.role = :role AND u.verified = false AND u.createdAt >= :from AND u.createdAt < :to
            ORDER BY u.createdAt
            """)
    java.util.List<com.manyorder.api.domain.admin.NamedRef> findCohortNotVerified(
            @Param("role") UserRole role, @Param("from") LocalDateTime from, @Param("to") LocalDateTime to,
            org.springframework.data.domain.Pageable pageable);

    /** Cohort members (signed up in range) who verified but have not created a store. */
    @Query("""
            SELECT u.id AS id, u.fullName AS name FROM User u
            WHERE u.role = :role AND u.createdAt >= :from AND u.createdAt < :to
              AND NOT EXISTS (SELECT 1 FROM Merchant m WHERE m.owner = u)
            ORDER BY u.createdAt
            """)
    java.util.List<com.manyorder.api.domain.admin.NamedRef> findCohortWithoutStore(
            @Param("role") UserRole role, @Param("from") LocalDateTime from, @Param("to") LocalDateTime to,
            org.springframework.data.domain.Pageable pageable);

    /** Accounts of a role that signed up within the range, newest first (the "Signed up"
     *  list). Name and email only; the shop is joined separately. Paged so the list is
     *  capped. */
    @Query("""
            SELECT u.id AS id, u.fullName AS name, u.email AS email, u.createdAt AS createdAt FROM User u
            WHERE u.role = :role AND u.createdAt >= :from AND u.createdAt < :to
            ORDER BY u.createdAt DESC
            """)
    java.util.List<com.manyorder.api.domain.admin.SignedUpUserRef> findSignedUpInRange(
            @Param("role") UserRole role, @Param("from") LocalDateTime from, @Param("to") LocalDateTime to,
            org.springframework.data.domain.Pageable pageable);

    /**
     * One page of accounts of a role (the admin owners list), newest signup first, each with
     * how many live (non-archived) shops it runs. {@code like} (already lower-cased, null for
     * none) matches the name or email. Account-level only: name, email, shop count and signup
     * date. With no search its total equals {@link #countByRole}, so it matches the tile.
     */
    @Query(value = """
            SELECT u.id AS userId, u.fullName AS name, u.email AS email,
                   (SELECT COUNT(m) FROM Merchant m WHERE m.owner = u AND m.archivedAt IS NULL) AS shopCount,
                   u.createdAt AS signedUpAt
            FROM User u
            WHERE u.role = :role
              AND (:like IS NULL OR LOWER(u.fullName) LIKE :like OR LOWER(u.email) LIKE :like)
            ORDER BY u.createdAt DESC
            """,
           countQuery = """
            SELECT COUNT(u) FROM User u
            WHERE u.role = :role
              AND (:like IS NULL OR LOWER(u.fullName) LIKE :like OR LOWER(u.email) LIKE :like)
            """)
    org.springframework.data.domain.Page<com.manyorder.api.domain.admin.AdminOwnerRow> searchOwnersWithShopCounts(
            @Param("role") UserRole role, @Param("like") String like, org.springframework.data.domain.Pageable pageable);
}