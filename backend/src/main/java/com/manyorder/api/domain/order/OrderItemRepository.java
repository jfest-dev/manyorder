package com.manyorder.api.domain.order;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.manyorder.api.domain.merchant.Merchant;
import com.manyorder.api.domain.product.Product;

public interface OrderItemRepository extends JpaRepository<OrderItem, Long> {

    List<OrderItem> findByOrder(Order order);

    /**
     * Null out the product link on every order line for a product being deleted,
     * so order history survives, the line keeps its snapshotted name and price.
     */
    @Modifying(flushAutomatically = true)
    @Query("UPDATE OrderItem oi SET oi.product = null WHERE oi.product = :product")
    int detachProduct(@Param("product") Product product);

    /**
     * Units sold per product for a store: total quantity across sales. A sale is a
     * paid order that is not cancelled, whatever its order status, so unpaid and
     * refunded orders never count. One query for the whole store, mapped to a
     * productId -> unitsSold map by the caller. Products with no sales are simply
     * absent (treated as 0).
     */
    @Query("""
            SELECT oi.product.id, SUM(oi.quantity)
            FROM OrderItem oi
            WHERE oi.order.merchant = :merchant
              AND oi.order.paymentStatus = com.manyorder.api.domain.order.PaymentStatus.PAID
              AND oi.order.status <> com.manyorder.api.domain.order.OrderStatus.CANCELLED
            GROUP BY oi.product.id
            """)
    List<Object[]> sumSoldByMerchant(@Param("merchant") Merchant merchant);

    /** Units sold for a single product across sales (paid, not cancelled); 0 when none. */
    @Query("""
            SELECT COALESCE(SUM(oi.quantity), 0)
            FROM OrderItem oi
            WHERE oi.product = :product
              AND oi.order.paymentStatus = com.manyorder.api.domain.order.PaymentStatus.PAID
              AND oi.order.status <> com.manyorder.api.domain.order.OrderStatus.CANCELLED
            """)
    long sumSoldForProduct(@Param("product") Product product);

    /** Total units sold across the whole store (all products, incl. now-inactive). */
    @Query("""
            SELECT COALESCE(SUM(oi.quantity), 0)
            FROM OrderItem oi
            WHERE oi.order.merchant = :merchant
              AND oi.order.paymentStatus = com.manyorder.api.domain.order.PaymentStatus.PAID
              AND oi.order.status <> com.manyorder.api.domain.order.OrderStatus.CANCELLED
            """)
    long sumAllSoldByMerchant(@Param("merchant") Merchant merchant);

    // --- Public (storefront-only) variants: exclude MANUAL orders so a merchant
    //     can't inflate the public "sold" numbers from their own dashboard. ---

    @Query("""
            SELECT oi.product.id, SUM(oi.quantity)
            FROM OrderItem oi
            WHERE oi.order.merchant = :merchant
              AND oi.order.paymentStatus = com.manyorder.api.domain.order.PaymentStatus.PAID
              AND oi.order.status <> com.manyorder.api.domain.order.OrderStatus.CANCELLED
              AND oi.order.source = :source
            GROUP BY oi.product.id
            """)
    List<Object[]> sumSoldByMerchantAndSource(@Param("merchant") Merchant merchant,
                                              @Param("source") OrderSource source);

    @Query("""
            SELECT COALESCE(SUM(oi.quantity), 0)
            FROM OrderItem oi
            WHERE oi.order.merchant = :merchant
              AND oi.order.paymentStatus = com.manyorder.api.domain.order.PaymentStatus.PAID
              AND oi.order.status <> com.manyorder.api.domain.order.OrderStatus.CANCELLED
              AND oi.order.source = :source
            """)
    long sumAllSoldByMerchantAndSource(@Param("merchant") Merchant merchant,
                                       @Param("source") OrderSource source);

    /** Storefront units sold per product since a cutoff (order createdAt). Drives
     *  the rolling-window Bestseller badge; older sales fall out automatically. */
    @Query("""
            SELECT oi.product.id, SUM(oi.quantity)
            FROM OrderItem oi
            WHERE oi.order.merchant = :merchant
              AND oi.order.paymentStatus = com.manyorder.api.domain.order.PaymentStatus.PAID
              AND oi.order.status <> com.manyorder.api.domain.order.OrderStatus.CANCELLED
              AND oi.order.source = :source AND oi.order.createdAt >= :since
            GROUP BY oi.product.id
            """)
    List<Object[]> sumSoldByMerchantAndSourceSince(@Param("merchant") Merchant merchant,
                                                   @Param("source") OrderSource source,
                                                   @Param("since") java.time.LocalDateTime since);
}
