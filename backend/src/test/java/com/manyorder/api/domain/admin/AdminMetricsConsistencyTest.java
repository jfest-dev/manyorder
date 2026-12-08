package com.manyorder.api.domain.admin;

import java.time.LocalDateTime;
import java.util.concurrent.atomic.AtomicLong;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.Transactional;

import com.manyorder.api.domain.customer.CustomerRepository;
import com.manyorder.api.domain.merchant.Merchant;
import com.manyorder.api.domain.merchant.MerchantRepository;
import com.manyorder.api.domain.user.User;
import com.manyorder.api.domain.user.UserRepository;
import com.manyorder.api.domain.user.UserRole;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * The admin dashboard tile numbers agree with the lists they open. The shop statuses
 * partition every shop (Active + Suspended + Deleted = Shops), and Protected counts only
 * live shops; the metrics response reports those same definitions.
 */
@SpringBootTest
@Transactional
class AdminMetricsConsistencyTest {

    @Autowired AdminMerchantService service;
    @Autowired MerchantRepository merchantRepository;
    @Autowired UserRepository userRepository;
    @Autowired CustomerRepository customerRepository;

    private static final AtomicLong UNIQ = new AtomicLong();

    @Test
    void activeSuspendedAndDeletedAlwaysPartitionTheShops() {
        // The definitions are mutually exclusive and cover every shop, so this holds for any
        // data (including a suspended-and-archived shop, which reads as Suspended, not Deleted).
        shop(m -> {});                                                   // active
        shop(m -> m.setSuspendedAt(NOW));                                // suspended
        shop(m -> m.setArchivedAt(NOW));                                 // deleted
        shop(m -> { m.setSuspendedAt(NOW); m.setArchivedAt(NOW); });     // suspended wins

        long active = merchantRepository.countByArchivedAtIsNullAndSuspendedAtIsNull();
        long suspended = merchantRepository.countBySuspendedAtIsNotNull();
        long deleted = merchantRepository.countByArchivedAtIsNotNullAndSuspendedAtIsNull();
        assertEquals(merchantRepository.count(), active + suspended + deleted);

        AdminMetricsResponse m = service.metrics();
        assertEquals(merchantRepository.count(), m.totalMerchants());
        assertEquals(active, m.activeMerchants());
        assertEquals(suspended, m.suspendedMerchants());
        assertEquals(deleted, m.archivedMerchants()); // the Deleted tile
    }

    @Test
    void protectedCountsOnlyLiveShops() {
        long liveBefore = merchantRepository.countByProtectedFromDeletionTrueAndArchivedAtIsNull();
        long anyBefore = merchantRepository.countByProtectedFromDeletionTrue();

        shop(m -> m.setProtectedFromDeletion(true));                               // protected and live
        shop(m -> { m.setProtectedFromDeletion(true); m.setArchivedAt(NOW); });    // protected but deleted

        // The Protected tile (live only) gains one; the raw "any" count gains both.
        assertEquals(liveBefore + 1, merchantRepository.countByProtectedFromDeletionTrueAndArchivedAtIsNull());
        assertEquals(anyBefore + 2, merchantRepository.countByProtectedFromDeletionTrue());
    }

    @Test
    void ownersAndCustomersMetricsMatchTheirListDefinitions() {
        AdminMetricsResponse m = service.metrics();
        assertEquals(userRepository.countByRole(UserRole.MERCHANT), m.owners());
        assertEquals(customerRepository.countCustomersInShops(null), m.totalCustomers());
        // The Customers list's unfiltered total is the same definition as the tile.
        assertEquals(m.totalCustomers(), service.searchCustomers(null, 1, 1).totalCustomers());
    }

    // --- seeding ---

    private static final LocalDateTime NOW = LocalDateTime.of(2026, 6, 1, 0, 0);

    private interface Tweak { void apply(Merchant m); }

    private void shop(Tweak tweak) {
        long n = UNIQ.incrementAndGet();
        User owner = new User("Owner " + n, "cons-" + n + "-" + System.nanoTime() + "@test.com", "x", UserRole.MERCHANT);
        ReflectionTestUtils.setField(owner, "createdAt", LocalDateTime.of(2026, 1, 1, 0, 0));
        owner = userRepository.save(owner);
        Merchant m = new Merchant(owner, "Shop " + n, "cons-slug-" + n + "-" + System.nanoTime(), owner.getEmail(), "90000000");
        m.setCurrency("SGD");
        ReflectionTestUtils.setField(m, "createdAt", LocalDateTime.of(2026, 1, 1, 0, 0));
        tweak.apply(m);
        merchantRepository.save(m);
    }
}
