package com.manyorder.api.domain.whatsapprequest;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.manyorder.api.domain.merchant.Merchant;

public interface WhatsappRequestRepository extends JpaRepository<WhatsappRequest, Long> {

    /** Idempotency lookup: one row per (store, refCode). */
    Optional<WhatsappRequest> findByMerchantAndRefCode(Merchant merchant, String refCode);

    /** Seller inbox, newest first, for one store and one status. */
    List<WhatsappRequest> findByMerchantAndStatusOrderByCreatedAtDesc(Merchant merchant, WhatsappRequestStatus status);

    long countByMerchantAndStatus(Merchant merchant, WhatsappRequestStatus status);

    /** Requests of this status that arrived after the given moment — for the sidebar
     *  "new" dot, counting requests that came in since Orders was last opened. */
    long countByMerchantAndStatusAndCreatedAtAfter(Merchant merchant, WhatsappRequestStatus status, LocalDateTime since);

    Optional<WhatsappRequest> findByMerchantAndId(Merchant merchant, Long id);

    /** The request a single order was converted from, for showing its ref on the order. */
    Optional<WhatsappRequest> findByMerchantAndConvertedOrderId(Merchant merchant, Long convertedOrderId);

    /** Batch map of convertedOrderId -> refCode for a page of orders, so the Orders
     *  list can show and search each converted order's request ref in one query. */
    @Query("SELECT r.convertedOrderId, r.refCode FROM WhatsappRequest r "
            + "WHERE r.merchant = :merchant AND r.convertedOrderId IN :orderIds")
    List<Object[]> findRefCodesByConvertedOrderIds(@Param("merchant") Merchant merchant,
                                                   @Param("orderIds") List<Long> orderIds);

    /** Expired, still-NEW requests to mark EXPIRED (a window of ids per sweep batch). */
    @Query("SELECT r.id FROM WhatsappRequest r WHERE r.status = com.manyorder.api.domain.whatsapprequest.WhatsappRequestStatus.NEW AND r.expiresAt < :now ORDER BY r.id")
    List<Long> findExpiredNewIds(@Param("now") LocalDateTime now, Pageable pageable);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("UPDATE WhatsappRequest r SET r.status = com.manyorder.api.domain.whatsapprequest.WhatsappRequestStatus.EXPIRED WHERE r.id IN :ids")
    int markExpired(@Param("ids") List<Long> ids);

    /** Old rows to hard-delete (a window of ids per sweep batch): past their life and
     *  the seller is done with them (EXPIRED or DISMISSED). CONVERTED rows are kept so
     *  the created order keeps its "made from request" link. */
    @Query("SELECT r.id FROM WhatsappRequest r WHERE r.expiresAt < :now AND r.status IN (com.manyorder.api.domain.whatsapprequest.WhatsappRequestStatus.EXPIRED, com.manyorder.api.domain.whatsapprequest.WhatsappRequestStatus.DISMISSED) ORDER BY r.id")
    List<Long> findSweepableIds(@Param("now") LocalDateTime now, Pageable pageable);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM WhatsappRequest r WHERE r.id IN :ids")
    int deleteByIdIn(@Param("ids") List<Long> ids);
}
