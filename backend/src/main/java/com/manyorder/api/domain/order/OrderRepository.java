package com.manyorder.api.domain.order;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.manyorder.api.domain.customer.Customer;
import com.manyorder.api.domain.customer.CustomerOrderStats;
import com.manyorder.api.domain.merchant.Merchant;

public interface OrderRepository extends JpaRepository<Order, Long> {
    List<Order> findByMerchantOrderByCreatedAtDesc(Merchant merchant);
    Optional<Order> findByMerchantAndId(Merchant merchant, Long id);
    long countByMerchant(Merchant merchant);

    /** Orders placed for this store at or after the given time (admin shops list: last 30 days). */
    long countByMerchantAndCreatedAtGreaterThanEqual(Merchant merchant, LocalDateTime since);

    /** Total revenue for a store: a sale is a paid order that is not cancelled, whatever its
     *  order status, so unpaid and refunded orders never count. */
    @Query("SELECT COALESCE(SUM(o.totalAmount), 0) FROM Order o WHERE o.merchant = :merchant"
            + " AND o.paymentStatus = com.manyorder.api.domain.order.PaymentStatus.PAID"
            + " AND o.status <> com.manyorder.api.domain.order.OrderStatus.CANCELLED")
    BigDecimal sumRevenue(@Param("merchant") Merchant merchant);

    /** Recorded revenue per merchant, grouped in the database, so the admin list can rank by
     *  sales and show a sales figure with one query, never one per shop. A sale is a paid order
     *  that is not cancelled, so unpaid and refunded orders never count. */
    @Query("""
            SELECT o.merchant.id AS id, COALESCE(SUM(o.totalAmount), 0) AS total
            FROM Order o
            WHERE o.paymentStatus = com.manyorder.api.domain.order.PaymentStatus.PAID
              AND o.status <> com.manyorder.api.domain.order.OrderStatus.CANCELLED
            GROUP BY o.merchant.id
            """)
    List<MerchantRevenueRow> revenueByMerchant();

    /** When the store's most recent order was placed, or null if it has none. */
    @Query("SELECT MAX(o.createdAt) FROM Order o WHERE o.merchant = :merchant")
    LocalDateTime findLastOrderAt(@Param("merchant") Merchant merchant);

    /** All orders of a checkout, by its shared tracking token (empty if unknown). */
    List<Order> findByTrackingToken(String trackingToken);
    List<Order> findByMerchantAndOrderGroupIdOrderByIdAsc(Merchant merchant, String orderGroupId);
    List<Order> findByMerchantAndStatusOrderByCreatedAtDesc(Merchant merchant, OrderStatus status);
    List<Order> findByMerchantAndCreatedAtBetween(Merchant merchant, LocalDateTime start, LocalDateTime end);

    /** How many orders this customer has at the store, excluding one status
     *  (cancelled) - drives the "first order only" discount check. */
    long countByMerchantAndCustomerAndStatusNot(Merchant merchant, Customer customer, OrderStatus excludedStatus);

    /**
     * How many orders are still waiting for the merchant to act, for the sidebar
     * badge: orders of this store placed through the storefront (not the merchant's
     * own manual entries) that are still in the first status ({@code status}, i.e.
     * PENDING). It is not tied to any "seen" timestamp, so it drops only when the
     * merchant moves an order out of that status (confirm, cancel, anything that
     * leaves PENDING); cancelled orders, being out of PENDING, never count.
     */
    @Query("""
            SELECT COUNT(o) FROM Order o
            WHERE o.merchant = :merchant
              AND o.source = :source
              AND o.status = :status
            """)
    long countPending(@Param("merchant") Merchant merchant,
                      @Param("source") OrderSource source,
                      @Param("status") OrderStatus status);

    /** Null out the customer FK on this customer's orders before the customer row
     *  is deleted, so past orders survive (their contact snapshot stays intact),
     *  mirroring how deleting a product detaches its order lines. */
    @Modifying(flushAutomatically = true)
    @Query("UPDATE Order o SET o.customer = null WHERE o.customer = :customer")
    int detachCustomer(@Param("customer") Customer customer);

    /** Per-customer order aggregate for a store. Order count and the first/last order span every
     *  non-cancelled order; total spent counts only sales (a paid order that is not cancelled), so
     *  unpaid and refunded orders add nothing to spend. */
    @Query("""
        SELECT o.customer.id AS customerId, COUNT(o) AS orderCount,
               COALESCE(SUM(CASE WHEN o.paymentStatus = com.manyorder.api.domain.order.PaymentStatus.PAID
                                  AND o.status <> com.manyorder.api.domain.order.OrderStatus.CANCELLED
                                 THEN o.totalAmount ELSE 0 END), 0) AS totalSpent,
               MIN(o.createdAt) AS firstOrderAt, MAX(o.createdAt) AS lastOrderAt
        FROM Order o
        WHERE o.merchant = :merchant AND o.customer IS NOT NULL AND o.status <> :excludedStatus
        GROUP BY o.customer.id
        """)
    List<CustomerOrderStats> aggregateCustomerStats(@Param("merchant") Merchant merchant,
                                                     @Param("excludedStatus") OrderStatus excludedStatus);

    /**
     * One page of orders across every store for the admin orders list, newest first.
     * All filtering, ordering and the LIMIT/OFFSET happen in the database, so the list
     * never loads more than one page even with very many orders. The window is the
     * half-open [from, to) UTC range; {@code status} narrows by order status; {@code q}
     * (already lower-cased, empty for none) matches the store name, and {@code orderId}
     * matches an exact order number when the search term was a number.
     */
    @Query(value = """
            SELECT o FROM Order o
            WHERE o.createdAt >= :from AND o.createdAt < :to
              AND o.status IN :statuses
              AND (:like IS NULL OR LOWER(o.merchant.name) LIKE :like OR o.id = :orderId)
            ORDER BY o.createdAt DESC, o.id DESC
            """,
           countQuery = """
            SELECT COUNT(o) FROM Order o
            WHERE o.createdAt >= :from AND o.createdAt < :to
              AND o.status IN :statuses
              AND (:like IS NULL OR LOWER(o.merchant.name) LIKE :like OR o.id = :orderId)
            """)
    Page<Order> adminSearch(@Param("from") LocalDateTime from, @Param("to") LocalDateTime to,
                            @Param("statuses") Collection<OrderStatus> statuses, @Param("like") String like,
                            @Param("orderId") Long orderId, Pageable pageable);

    /** Per-status order counts for the admin orders list's status filter: how many orders
     *  each status holds within the date range and search term, ignoring which statuses
     *  are currently selected (so each option shows what it would yield). The status
     *  selection is applied separately in {@link #adminSearch}. */
    @Query("""
            SELECT o.status, COUNT(o) FROM Order o
            WHERE o.createdAt >= :from AND o.createdAt < :to
              AND (:like IS NULL OR LOWER(o.merchant.name) LIKE :like OR o.id = :orderId)
            GROUP BY o.status
            """)
    List<Object[]> adminStatusCounts(@Param("from") LocalDateTime from, @Param("to") LocalDateTime to,
                                     @Param("like") String like, @Param("orderId") Long orderId);

    // Admin cross-store views (Module 12). Customer data itself stays store-scoped.
    List<Order> findByCustomer(Customer customer);
    List<Order> findByStatus(OrderStatus status);
    List<Order> findByCreatedAtBetween(LocalDateTime start, LocalDateTime end);

    // --- Admin Overview: grouped aggregates, never a per-store loop. ---

    /** Recorded order value grouped by store currency since a cutoff. A sale is a paid order that
     *  is not cancelled, so both the value and the order count ignore unpaid and refunded orders. */
    @Query("""
            SELECT o.merchant.currency AS currency, COALESCE(SUM(o.totalAmount), 0) AS total, COUNT(o) AS orders
            FROM Order o
            WHERE o.paymentStatus = com.manyorder.api.domain.order.PaymentStatus.PAID
              AND o.status <> com.manyorder.api.domain.order.OrderStatus.CANCELLED
              AND o.createdAt >= :since
            GROUP BY o.merchant.currency
            ORDER BY o.merchant.currency
            """)
    List<CurrencyValueRow> valueByCurrencySince(@Param("since") LocalDateTime since);

    /** Timestamps of all orders since a cutoff, for bucketing into per-day counts in memory. */
    @Query("SELECT o.createdAt FROM Order o WHERE o.createdAt >= :since")
    List<LocalDateTime> createdAtSince(@Param("since") LocalDateTime since);

    /** Stores ranked by order count since a cutoff, with recorded value. The order count spans
     *  every order in the window; the value counts only sales (a paid order that is not cancelled). */
    @Query("""
            SELECT o.merchant.id AS id, o.merchant.name AS name, o.merchant.slug AS slug,
                   o.merchant.currency AS currency, COUNT(o) AS orders,
                   COALESCE(SUM(CASE WHEN o.paymentStatus = com.manyorder.api.domain.order.PaymentStatus.PAID
                                      AND o.status <> com.manyorder.api.domain.order.OrderStatus.CANCELLED
                                     THEN o.totalAmount ELSE 0 END), 0) AS value
            FROM Order o
            WHERE o.createdAt >= :since
            GROUP BY o.merchant.id, o.merchant.name, o.merchant.slug, o.merchant.currency
            ORDER BY COUNT(o) DESC
            """)
    List<TopStoreRow> topStoresSince(@Param("since") LocalDateTime since,
                                     Pageable pageable);

    // --- Range-scoped admin analytics: one half-open [from, to) scan, grouped in memory. ---

    /** Per-order facts for orders created in the half-open range, for the range analytics. */
    @Query("""
            SELECT o.id AS id, o.createdAt AS createdAt, o.status AS status, o.paymentStatus AS paymentStatus,
                   o.orderType AS orderType,
                   o.source AS source, o.merchant.currency AS currency, o.totalAmount AS totalAmount,
                   o.discountCode AS discountCode, o.merchant.id AS merchantId,
                   o.merchant.name AS merchantName, o.merchant.slug AS merchantSlug
            FROM Order o
            WHERE o.createdAt >= :from AND o.createdAt < :to
            """)
    List<OrderFactRow> findOrderFactsBetween(@Param("from") LocalDateTime from, @Param("to") LocalDateTime to);

    /** Orders still waiting for the merchant (PENDING) since before the cutoff, oldest
     *  first, for the admin "needs action" list. */
    @Query("""
            SELECT o.id AS id, o.merchant.id AS merchantId, o.merchant.name AS merchantName, o.createdAt AS createdAt
            FROM Order o
            WHERE o.status = com.manyorder.api.domain.order.OrderStatus.PENDING AND o.createdAt < :cutoff
            ORDER BY o.createdAt ASC
            """)
    List<WaitingOrderRow> findOrdersWaitingSince(@Param("cutoff") LocalDateTime cutoff, Pageable pageable);

    /** Projection for a long-waiting order. */
    interface WaitingOrderRow {
        Long getId();
        Long getMerchantId();
        String getMerchantName();
        LocalDateTime getCreatedAt();
    }
}
