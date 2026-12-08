package com.manyorder.api.domain.customer;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.manyorder.api.domain.merchant.Merchant;

public interface CustomerRepository extends JpaRepository<Customer, Long> {

    List<Customer> findByMerchant(Merchant merchant);
    long countByMerchant(Merchant merchant);

    /** Customers of live (non-archived) shops, optionally narrowed to shops whose name
     *  matches {@code like} (already lower-cased, null for all). The admin Customers tile and
     *  its list both use this, so the list total matches the tile. Archived shops are
     *  excluded, matching the shops the list itself shows. */
    @Query("""
            SELECT COUNT(c) FROM Customer c
            WHERE c.merchant.archivedAt IS NULL
              AND (:like IS NULL OR LOWER(c.merchant.name) LIKE :like)
            """)
    long countCustomersInShops(@Param("like") String like);
    Optional<Customer> findByMerchantAndId(Merchant merchant, Long id);
    Optional<Customer> findByMerchantAndEmail(Merchant merchant, String email);

    /** Identity match on the digits-only phone, so formatting differences of the
     *  same number resolve to one customer. */
    Optional<Customer> findByMerchantAndPhoneNormalized(Merchant merchant, String phoneNormalized);

    /** Rows created before phoneNormalized existed (or otherwise unset), for the
     *  one-time backfill. */
    List<Customer> findByPhoneNormalizedIsNull();
}