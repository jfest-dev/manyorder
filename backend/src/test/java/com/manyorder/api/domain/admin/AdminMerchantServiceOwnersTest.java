package com.manyorder.api.domain.admin;

import java.time.LocalDateTime;
import java.util.List;
import java.util.concurrent.atomic.AtomicLong;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.Transactional;

import com.manyorder.api.domain.merchant.Merchant;
import com.manyorder.api.domain.merchant.MerchantRepository;
import com.manyorder.api.domain.user.User;
import com.manyorder.api.domain.user.UserRepository;
import com.manyorder.api.domain.user.UserRole;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** The admin owners list: merchant accounts with their live-shop count and signup date,
 *  newest first, searchable, and a total that matches the Owners tile count. */
@SpringBootTest
@Transactional
class AdminMerchantServiceOwnersTest {

    @Autowired AdminMerchantService service;
    @Autowired UserRepository userRepository;
    @Autowired MerchantRepository merchantRepository;

    private static final AtomicLong UNIQ = new AtomicLong();

    @Test
    void listsOwnersNewestFirstWithLiveShopCountsAndSearch() {
        String tag = "own-" + System.nanoTime();
        // A signed up first and runs two live shops plus one deleted (archived) shop.
        User a = owner(tag + " Ann", LocalDateTime.of(2026, 1, 1, 0, 0));
        shop(a, false);
        shop(a, false);
        shop(a, true); // archived: excluded from the live count
        // B signed up later and runs no shop.
        User b = owner(tag + " Bo", LocalDateTime.of(2026, 2, 1, 0, 0));

        var page = service.searchOwners(tag, 1, 20);
        List<AdminOwnersPage.Row> rows = page.content();
        assertEquals(2, rows.size());
        // Newest signup first: Bo then Ann.
        assertEquals(b.getId(), rows.get(0).userId());
        assertEquals(0, rows.get(0).shopCount());
        assertEquals(a.getId(), rows.get(1).userId());
        assertEquals(2, rows.get(1).shopCount()); // archived shop not counted
        // Account-level only: email present, and the row carries no phone field at all.
        assertEquals(a.getEmail(), rows.get(1).email());
    }

    @Test
    void totalMatchesTheOwnersTileCount() {
        // Seed one more merchant account so the count is non-trivial.
        owner("own-count-" + System.nanoTime(), LocalDateTime.of(2026, 1, 1, 0, 0));
        long tile = userRepository.countByRole(UserRole.MERCHANT);
        // With no search the list total equals the tile's number, by the same definition.
        assertEquals(tile, service.searchOwners(null, 1, 1).totalElements());
    }

    // --- seeding helpers ---

    private User owner(String name, LocalDateTime createdAt) {
        long n = UNIQ.incrementAndGet();
        User u = new User(name, "ow-" + n + "-" + System.nanoTime() + "@test.com", "x", UserRole.MERCHANT);
        ReflectionTestUtils.setField(u, "createdAt", createdAt);
        return userRepository.save(u);
    }

    private void shop(User owner, boolean archived) {
        long n = UNIQ.incrementAndGet();
        Merchant m = new Merchant(owner, "Shop " + n, "own-slug-" + n + "-" + System.nanoTime(), owner.getEmail(), "90000000");
        m.setCurrency("SGD");
        ReflectionTestUtils.setField(m, "createdAt", LocalDateTime.of(2026, 1, 1, 0, 0));
        if (archived) m.setArchivedAt(LocalDateTime.of(2026, 3, 1, 0, 0));
        merchantRepository.save(m);
    }
}
