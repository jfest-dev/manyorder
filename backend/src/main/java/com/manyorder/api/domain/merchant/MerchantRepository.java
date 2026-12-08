package com.manyorder.api.domain.merchant;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.manyorder.api.domain.admin.AdminCustomerShopRow;
import com.manyorder.api.domain.user.User;

public interface MerchantRepository extends JpaRepository<Merchant, Long> {
    List<Merchant> findByOwnerOrderByCreatedAtAsc(User owner);
    long countByOwner(User owner);
    Optional<Merchant> findBySlug(String slug);
    // existsBySlug intentionally scans ALL rows (incl. archived) so a slug
    // stays reserved after archiving and can never be reassigned.
    boolean existsBySlug(String slug);

    // Active-only variants: archived stores are excluded from listing, the
    // store-limit count, and public/staff slug lookups.
    List<Merchant> findByOwnerAndArchivedAtIsNullOrderByCreatedAtAsc(User owner);
    long countByOwnerAndArchivedAtIsNull(User owner);

    // Public/staff slug lookup: a store must be neither archived (merchant closed
    // it) nor suspended (admin blocked it) to be reachable.
    Optional<Merchant> findBySlugAndArchivedAtIsNullAndSuspendedAtIsNull(String slug);

    /** True if this owner has at least one admin-suspended store (drives the login gate). */
    boolean existsByOwnerAndSuspendedAtIsNotNull(User owner);

    // Admin dashboard: every shop that still exists (active, suspended or protected),
    // so the shops table lists them all including those with zero orders.
    List<Merchant> findByArchivedAtIsNull();

    // Admin dashboard metrics.
    long countByArchivedAtIsNullAndSuspendedAtIsNull();   // active
    long countBySuspendedAtIsNotNull();                   // suspended
    long countByArchivedAtIsNotNull();                    // archived (any)
    long countByArchivedAtIsNotNullAndSuspendedAtIsNull(); // deleted (archived, not suspended): the Deleted tile
    long countByProtectedFromDeletionTrue();              // protected from deletion (any)
    long countByProtectedFromDeletionTrueAndArchivedAtIsNull(); // protected and still live: the Protected tile

    // --- Admin dashboard: named lists for the "needs action" rows and drop-off drill-down. ---

    /** Active stores created before the cutoff that still have no products. */
    @Query("""
            SELECT m.id AS id, m.name AS name FROM Merchant m
            WHERE m.archivedAt IS NULL AND m.suspendedAt IS NULL AND m.createdAt < :cutoff
              AND NOT EXISTS (SELECT 1 FROM Product p WHERE p.merchant = m)
            ORDER BY m.createdAt
            """)
    List<com.manyorder.api.domain.admin.NamedRef> findActiveStoresWithoutProductsBefore(
            @Param("cutoff") LocalDateTime cutoff, Pageable pageable);

    /** Active stores that have products but no order since the cutoff (gone quiet). */
    @Query("""
            SELECT m.id AS id, m.name AS name FROM Merchant m
            WHERE m.archivedAt IS NULL AND m.suspendedAt IS NULL
              AND EXISTS (SELECT 1 FROM Product p WHERE p.merchant = m)
              AND NOT EXISTS (SELECT 1 FROM Order o WHERE o.merchant = m AND o.createdAt >= :since)
            ORDER BY m.createdAt
            """)
    List<com.manyorder.api.domain.admin.NamedRef> findActiveStoresWithProductsButNoOrderSince(
            @Param("since") LocalDateTime since, Pageable pageable);

    /** Currently suspended stores, most recently suspended first. */
    @Query("SELECT m.id AS id, m.name AS name FROM Merchant m WHERE m.suspendedAt IS NOT NULL ORDER BY m.suspendedAt DESC")
    List<com.manyorder.api.domain.admin.NamedRef> findSuspendedStores(Pageable pageable);

    @Query("SELECT m.id AS id, m.name AS name FROM Merchant m WHERE m.archivedAt IS NULL AND m.suspendedAt IS NULL ORDER BY m.name")
    List<com.manyorder.api.domain.admin.NamedRef> findActiveStores(Pageable pageable);

    @Query("SELECT m.id AS id, m.name AS name FROM Merchant m WHERE m.protectedFromDeletion = true ORDER BY m.name")
    List<com.manyorder.api.domain.admin.NamedRef> findProtectedStores(Pageable pageable);

    /** Owners who created a store in the range but whose store has no product (drop-off). */
    @Query("""
            SELECT m.id AS id, m.name AS name FROM Merchant m
            WHERE m.createdAt >= :from AND m.createdAt < :to
              AND NOT EXISTS (SELECT 1 FROM Product p WHERE p.merchant = m)
            ORDER BY m.createdAt
            """)
    List<com.manyorder.api.domain.admin.NamedRef> findStoresInRangeWithoutProducts(
            @Param("from") LocalDateTime from, @Param("to") LocalDateTime to, Pageable pageable);

    /** Owners who created a store in the range whose store has products but no order (drop-off). */
    @Query("""
            SELECT m.id AS id, m.name AS name FROM Merchant m
            WHERE m.createdAt >= :from AND m.createdAt < :to
              AND EXISTS (SELECT 1 FROM Product p WHERE p.merchant = m)
              AND NOT EXISTS (SELECT 1 FROM Order o WHERE o.merchant = m)
            ORDER BY m.createdAt
            """)
    List<com.manyorder.api.domain.admin.NamedRef> findStoresInRangeWithProductsButNoOrder(
            @Param("from") LocalDateTime from, @Param("to") LocalDateTime to, Pageable pageable);
    long countByCreatedAtAfter(java.time.LocalDateTime cutoff);

    // --- Range-scoped admin analytics (half-open [from, to)). ---

    /** Stores created within the range. */
    long countByCreatedAtGreaterThanEqualAndCreatedAtLessThan(LocalDateTime from, LocalDateTime to);

    /** Stores whose earliest product landed within the range (first-product-in-range). */
    @Query("""
            SELECT COUNT(m) FROM Merchant m
            WHERE (SELECT MIN(p.createdAt) FROM Product p WHERE p.merchant = m) >= :from
              AND (SELECT MIN(p.createdAt) FROM Product p WHERE p.merchant = m) < :to
            """)
    long countWithFirstProductBetween(@Param("from") LocalDateTime from, @Param("to") LocalDateTime to);

    /** Stores whose earliest order landed within the range (first-order-in-range). */
    @Query("""
            SELECT COUNT(m) FROM Merchant m
            WHERE (SELECT MIN(o.createdAt) FROM Order o WHERE o.merchant = m) >= :from
              AND (SELECT MIN(o.createdAt) FROM Order o WHERE o.merchant = m) < :to
            """)
    long countWithFirstOrderBetween(@Param("from") LocalDateTime from, @Param("to") LocalDateTime to);
    java.util.List<Merchant> findAllByOrderByCreatedAtDesc();

    // --- Admin Overview ---

    /** The newest stores overall (Overview "newest stores"). */
    List<Merchant> findTop5ByOrderByCreatedAtDesc();

    /** Suspended stores, most-recently suspended first (Needs attention). */
    List<Merchant> findTop5BySuspendedAtIsNotNullOrderBySuspendedAtDesc();

    // Needs-attention categories: each returns a capped list plus a true total count.
    // Archived stores are excluded throughout (a closed store needs no attention).

    @Query("SELECT m FROM Merchant m WHERE m.owner.verified = false AND m.archivedAt IS NULL ORDER BY m.createdAt DESC")
    List<Merchant> findUnverifiedOwnerStores(Pageable pageable);
    @Query("SELECT COUNT(m) FROM Merchant m WHERE m.owner.verified = false AND m.archivedAt IS NULL")
    long countUnverifiedOwnerStores();

    @Query("SELECT m FROM Merchant m WHERE m.archivedAt IS NULL AND NOT EXISTS "
            + "(SELECT p FROM Product p WHERE p.merchant = m) ORDER BY m.createdAt DESC")
    List<Merchant> findStoresWithoutProducts(Pageable pageable);
    @Query("SELECT COUNT(m) FROM Merchant m WHERE m.archivedAt IS NULL AND NOT EXISTS "
            + "(SELECT p FROM Product p WHERE p.merchant = m)")
    long countStoresWithoutProducts();

    @Query("SELECT m FROM Merchant m WHERE m.archivedAt IS NULL AND m.suspendedAt IS NULL AND NOT EXISTS "
            + "(SELECT o FROM Order o WHERE o.merchant = m AND o.createdAt >= :since) ORDER BY m.createdAt DESC")
    List<Merchant> findActiveStoresWithoutRecentOrders(@Param("since") LocalDateTime since, Pageable pageable);
    @Query("SELECT COUNT(m) FROM Merchant m WHERE m.archivedAt IS NULL AND m.suspendedAt IS NULL AND NOT EXISTS "
            + "(SELECT o FROM Order o WHERE o.merchant = m AND o.createdAt >= :since)")
    long countActiveStoresWithoutRecentOrders(@Param("since") LocalDateTime since);

    /** Each listed owner's earliest shop (by creation time), for the dashboard "Signed up"
     *  list. One row per owner, unless two shops share the exact earliest timestamp (the
     *  caller keeps the first). Includes archived shops, so the person's first shop shows
     *  even if they later closed it. */
    @Query("""
            SELECT m.owner.id AS ownerId, m.id AS id, m.name AS name FROM Merchant m
            WHERE m.owner.id IN :ownerIds
              AND m.createdAt = (SELECT MIN(m2.createdAt) FROM Merchant m2 WHERE m2.owner = m.owner)
            """)
    List<com.manyorder.api.domain.admin.EarliestShopRef> findEarliestShopPerOwner(@Param("ownerIds") List<Long> ownerIds);

    /** Distinct non-blank business-type values across all stores, for the admin filter. */
    @Query("SELECT DISTINCT m.businessType FROM Merchant m WHERE m.businessType IS NOT NULL AND m.businessType <> '' ORDER BY m.businessType")
    List<String> findDistinctBusinessTypes();

    /**
     * One page of still-existing shops (archived ones excluded) with their customer
     * counts, for the admin customers list. Grouped and paged in the database, by shop
     * name; {@code q} (already lower-cased, empty for none) matches the shop name. Never
     * returns any individual customer's details.
     */
    @Query(value = """
            SELECT m.id AS id, m.name AS name, COUNT(c.id) AS customerCount
            FROM Merchant m LEFT JOIN Customer c ON c.merchant = m
            WHERE m.archivedAt IS NULL
              AND (:like IS NULL OR LOWER(m.name) LIKE :like)
            GROUP BY m.id, m.name
            ORDER BY LOWER(m.name) ASC
            """,
           countQuery = """
            SELECT COUNT(m) FROM Merchant m
            WHERE m.archivedAt IS NULL
              AND (:like IS NULL OR LOWER(m.name) LIKE :like)
            """)
    Page<AdminCustomerShopRow> searchShopsWithCustomerCounts(@Param("like") String like, Pageable pageable);
}
