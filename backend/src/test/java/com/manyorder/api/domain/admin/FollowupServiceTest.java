package com.manyorder.api.domain.admin;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.Transactional;

import com.manyorder.api.domain.merchant.Merchant;
import com.manyorder.api.domain.merchant.MerchantRepository;
import com.manyorder.api.domain.order.Order;
import com.manyorder.api.domain.order.OrderRepository;
import com.manyorder.api.domain.order.OrderStatus;
import com.manyorder.api.domain.order.OrderType;
import com.manyorder.api.domain.product.Product;
import com.manyorder.api.domain.product.ProductRepository;
import com.manyorder.api.domain.user.User;
import com.manyorder.api.domain.user.UserRepository;
import com.manyorder.api.domain.user.UserRole;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * "Owners who need help": the stages partition every owner, the chip and tab counts equal the
 * lists they open, the thresholds and decisions decide what shows, and the median is computed
 * over the selected range. The identities hold whatever else the shared test DB holds, because
 * they are derived from one computed set; the per-owner checks use a unique search term so they
 * pick out only the owners this test seeds.
 */
@SpringBootTest
@Transactional
class FollowupServiceTest {

    @Autowired FollowupService service;
    @Autowired UserRepository userRepository;
    @Autowired MerchantRepository merchantRepository;
    @Autowired OrderRepository orderRepository;
    @Autowired ProductRepository productRepository;
    @Autowired FollowupDecisionRepository decisionRepository;
    @Autowired AdminAuditLogRepository auditLogRepository;

    private static final AtomicLong UNIQ = new AtomicLong();
    private static final LocalDateTime NOW = LocalDateTime.now(ZoneOffset.UTC);

    @Test
    void stagesPlusSellingPartitionTheOwners() {
        // Whatever else is in the shared DB, every subject owner lands in exactly one stage,
        // so the four help stages plus selling sum to the owner total.
        Map<FollowupStage, Long> raw = service.rawStageCounts();
        long sum = raw.get(FollowupStage.NO_SHOP) + raw.get(FollowupStage.NO_PRODUCTS)
                + raw.get(FollowupStage.NO_ORDERS) + raw.get(FollowupStage.WENT_QUIET)
                + raw.get(FollowupStage.SELLING);
        long totalOwners = service.summary(null, null).totalOwners();
        assertEquals(totalOwners, sum);
    }

    @Test
    void everyChipAndTabCountEqualsItsList() {
        // Seed one owner in each help stage so the counts are non-trivial.
        String tag = uniq("counts");
        ownerNoShop(tag, NOW.minusDays(5));
        ownerNoProducts(tag, NOW.minusDays(5));
        ownerNoOrders(tag, NOW.minusDays(20));
        ownerWentQuiet(tag, NOW.minusDays(40));

        for (String tab : new String[] {"open", "snoozed", "done"}) {
            FollowupsPage all = service.list(tab, null, null, 1, 500);
            long sumStages = 0;
            for (FollowupStage s : new FollowupStage[] {FollowupStage.NO_SHOP, FollowupStage.NO_PRODUCTS,
                    FollowupStage.NO_ORDERS, FollowupStage.WENT_QUIET, FollowupStage.ORDERS_WAITING}) {
                long chip = all.stageCounts().get(s.key());
                long listForChip = service.list(tab, s.key(), null, 1, 500).totalElements();
                assertEquals(listForChip, chip, "chip " + s.key() + " in tab " + tab);
                sumStages += chip;
            }
            // The "all" chip equals the whole tab, and the tab badge agrees.
            assertEquals(all.totalElements(), all.stageCounts().get("all"));
            assertEquals(all.totalElements(), sumStages);
            assertEquals(all.totalElements(), all.tabCounts().get(tab));
        }
    }

    @Test
    void anOwnerWithTwoShopsIsCountedOnceAtTheirMostAdvancedShop() {
        String tag = uniq("twoshops");
        User u = owner(tag, true, NOW.minusDays(30));
        Merchant plain = store(u, NOW.minusDays(30), false);   // a shop with no product
        Merchant selling = store(u, NOW.minusDays(29), false); // a shop with a product, no order
        product(selling, NOW.minusDays(20));

        FollowupsPage page = service.list("open", null, tag, 1, 100);
        long mine = page.content().stream().filter(r -> u.getId().equals(r.ownerUserId())).count();
        assertEquals(1, mine); // one row, not one per shop
        FollowupRow row = page.content().stream().filter(r -> u.getId().equals(r.ownerUserId())).findFirst().orElseThrow();
        // Most advanced shop: they have a product somewhere, so they are at no_orders, not no_products.
        assertEquals(FollowupStage.NO_ORDERS.key(), row.stage());
    }

    @Test
    void anOwnerAppearsOnlyOnceTheThresholdHasPassed() {
        String tag = uniq("threshold");
        User tooNew = owner(tag, true, NOW.minusDays(1)); // no shop, 1 day: under the 2 day rule
        User old = owner(tag, true, NOW.minusDays(5));    // no shop, 5 days: shown

        FollowupsPage page = service.list("open", FollowupStage.NO_SHOP.key(), tag, 1, 100);
        assertTrue(page.content().stream().anyMatch(r -> old.getId().equals(r.ownerUserId())));
        assertFalse(page.content().stream().anyMatch(r -> tooNew.getId().equals(r.ownerUserId())));
    }

    @Test
    void snoozeHidesFromOpenThenReturnsWhenItEnds() {
        String tag = uniq("snooze");
        User u = ownerNoProducts(tag, NOW.minusDays(10));
        User admin = admin();

        service.snooze(admin, FollowupSubjectType.OWNER, u.getId(), FollowupStage.NO_PRODUCTS.key(), 7);
        assertFalse(open(tag, u));             // gone from open
        assertTrue(inTab("snoozed", tag, u));  // shown under snoozed

        // When the snooze ends, the item is open again.
        FollowupDecision d = decisionRepository
                .findBySubjectTypeAndSubjectIdAndStage(FollowupSubjectType.OWNER, u.getId(), FollowupStage.NO_PRODUCTS.key())
                .orElseThrow();
        d.update(FollowupStatus.SNOOZED, NOW.minusDays(1), admin.getId());
        decisionRepository.save(d);
        assertTrue(open(tag, u));
        assertFalse(inTab("snoozed", tag, u));
    }

    @Test
    void doneIsFinalForThatStageAndReopenBringsItBack() {
        String tag = uniq("done");
        User u = ownerNoProducts(tag, NOW.minusDays(10));
        User admin = admin();

        service.markDone(admin, FollowupSubjectType.OWNER, u.getId(), FollowupStage.NO_PRODUCTS.key());
        assertFalse(open(tag, u));
        assertTrue(inTab("done", tag, u));

        service.reopen(admin, FollowupSubjectType.OWNER, u.getId(), FollowupStage.NO_PRODUCTS.key());
        assertTrue(open(tag, u));
        assertFalse(inTab("done", tag, u));
        assertNull(decisionRepository
                .findBySubjectTypeAndSubjectIdAndStage(FollowupSubjectType.OWNER, u.getId(), FollowupStage.NO_PRODUCTS.key())
                .orElse(null));
    }

    @Test
    void movingToAnotherStageDropsTheOldDecisionAndOpensAnewItem() {
        String tag = uniq("moving");
        User u = ownerNoProducts(tag, NOW.minusDays(10));
        User admin = admin();
        service.markDone(admin, FollowupSubjectType.OWNER, u.getId(), FollowupStage.NO_PRODUCTS.key());
        assertFalse(open(tag, u));

        // The owner adds a product: they move to no_orders. The no_products decision no longer
        // applies, so a fresh open item appears at the new stage.
        Merchant shop = merchantRepository.findAll().stream()
                .filter(m -> u.getId().equals(m.getOwner().getId())).findFirst().orElseThrow();
        product(shop, NOW.minusDays(9));

        FollowupRow row = service.list("open", null, tag, 1, 100).content().stream()
                .filter(r -> u.getId().equals(r.ownerUserId())).findFirst().orElseThrow();
        assertEquals(FollowupStage.NO_ORDERS.key(), row.stage());
        assertNull(row.decisionStatus()); // open, the old done does not carry over
    }

    @Test
    void medianDaysToFirstOrderUsesOnlyOwnersWhoSignedUpInTheRange() {
        // A historical window the shared test DB has no committed sign-ups in. Three owners with
        // first orders 2, 4 and 10 days after sign-up give a median of 4.
        LocalDateTime base = LocalDateTime.of(2029, 4, 10, 0, 0);
        firstOrderGap(base, 2);
        firstOrderGap(base, 4);
        firstOrderGap(base, 10);

        Long median = service.summary(LocalDateTime.of(2029, 4, 1, 0, 0), LocalDateTime.of(2029, 5, 1, 0, 0))
                .medianDaysToFirstOrder();
        assertEquals(4L, median);

        // A window with none returns null.
        assertNull(service.summary(LocalDateTime.of(2030, 1, 1, 0, 0), LocalDateTime.of(2030, 2, 1, 0, 0))
                .medianDaysToFirstOrder());
    }

    @Test
    void summaryOverAllTimeComputesInOnePassAndCarriesEveryStageKey() {
        // A light guard that the whole-dataset compute runs and shapes the counts the chips need.
        FollowupSummary s = service.summary(null, null);
        for (FollowupStage stage : new FollowupStage[] {FollowupStage.NO_SHOP, FollowupStage.NO_PRODUCTS,
                FollowupStage.NO_ORDERS, FollowupStage.WENT_QUIET, FollowupStage.ORDERS_WAITING}) {
            assertTrue(s.stageCounts().containsKey(stage.key()));
        }
        assertTrue(s.stageCounts().containsKey("all"));
        assertTrue(s.top().size() <= 5);
    }

    @Test
    void recordsShopAndOwnerSnapshotsForContactSnoozeDoneReopen() {
        String tag = uniq("snap");
        User u = ownerNoProducts(tag, NOW.minusDays(10)); // an owner with one live shop
        User admin = admin();
        Merchant shop = merchantRepository.findAll().stream()
                .filter(m -> u.getId().equals(m.getOwner().getId())).findFirst().orElseThrow();

        // Owner subject: the row targets the user, names the owner, and carries no shop name.
        service.logContact(admin, FollowupSubjectType.OWNER, u.getId());
        AdminAuditLog oc = latest("CONTACT_WHATSAPP", "USER", u.getId());
        assertEquals(u.getFullName(), oc.getTargetLabel());
        assertNull(oc.getStoreName());

        service.snooze(admin, FollowupSubjectType.OWNER, u.getId(), FollowupStage.NO_PRODUCTS.key(), 7);
        AdminAuditLog os = latest("FOLLOWUP_SNOOZE", "USER", u.getId());
        assertEquals(u.getFullName(), os.getTargetLabel());
        assertEquals("no_products 7", os.getDetail()); // stage and length, for the feed

        service.markDone(admin, FollowupSubjectType.OWNER, u.getId(), FollowupStage.NO_PRODUCTS.key());
        assertEquals(u.getFullName(), latest("FOLLOWUP_DONE", "USER", u.getId()).getTargetLabel());

        service.reopen(admin, FollowupSubjectType.OWNER, u.getId(), FollowupStage.NO_PRODUCTS.key());
        assertEquals(u.getFullName(), latest("FOLLOWUP_REOPEN", "USER", u.getId()).getTargetLabel());

        // Shop subject: the row targets the merchant and carries both the shop name and the owner.
        String stage = FollowupStage.ORDERS_WAITING.key();
        service.logContact(admin, FollowupSubjectType.SHOP, shop.getId());
        assertSnapshot(latest("CONTACT_WHATSAPP", "MERCHANT", shop.getId()), shop.getName(), u.getFullName());

        service.snooze(admin, FollowupSubjectType.SHOP, shop.getId(), stage, 7);
        AdminAuditLog ss = latest("FOLLOWUP_SNOOZE", "MERCHANT", shop.getId());
        assertSnapshot(ss, shop.getName(), u.getFullName());
        assertEquals("orders_waiting 7", ss.getDetail());

        service.markDone(admin, FollowupSubjectType.SHOP, shop.getId(), stage);
        assertSnapshot(latest("FOLLOWUP_DONE", "MERCHANT", shop.getId()), shop.getName(), u.getFullName());

        service.reopen(admin, FollowupSubjectType.SHOP, shop.getId(), stage);
        assertSnapshot(latest("FOLLOWUP_REOPEN", "MERCHANT", shop.getId()), shop.getName(), u.getFullName());
    }

    private static void assertSnapshot(AdminAuditLog log, String storeName, String ownerLabel) {
        assertEquals(storeName, log.getStoreName());
        assertEquals(ownerLabel, log.getTargetLabel());
    }

    private AdminAuditLog latest(String action, String targetType, Long targetId) {
        return auditLogRepository
                .findTop1ByTargetTypeAndTargetIdAndActionOrderByCreatedAtDesc(targetType, targetId, action)
                .orElseThrow();
    }

    // --- helpers ---

    private boolean open(String tag, User u) { return inTab("open", tag, u); }

    private boolean inTab(String tab, String tag, User u) {
        return service.list(tab, null, tag, 1, 500).content().stream()
                .anyMatch(r -> u.getId().equals(r.ownerUserId()));
    }

    private static String uniq(String base) { return base + "-" + UNIQ.incrementAndGet() + "-" + System.nanoTime(); }

    private User admin() {
        return owner("admin-" + UNIQ.incrementAndGet(), true, NOW.minusDays(1), UserRole.PLATFORM_ADMIN);
    }

    private User ownerNoShop(String tag, LocalDateTime signedUp) { return owner(tag, true, signedUp); }

    private User ownerNoProducts(String tag, LocalDateTime shopAt) {
        User u = owner(tag, true, shopAt.minusDays(1));
        store(u, shopAt, false);
        return u;
    }

    private User ownerNoOrders(String tag, LocalDateTime productAt) {
        User u = owner(tag, true, productAt.minusDays(2));
        Merchant m = store(u, productAt.minusDays(1), false);
        product(m, productAt);
        return u;
    }

    private User ownerWentQuiet(String tag, LocalDateTime lastOrderAt) {
        User u = owner(tag, true, lastOrderAt.minusDays(5));
        Merchant m = store(u, lastOrderAt.minusDays(4), false);
        product(m, lastOrderAt.minusDays(3));
        order(m, OrderStatus.DELIVERED, lastOrderAt);
        return u;
    }

    private void firstOrderGap(LocalDateTime signedUp, int days) {
        User u = owner("median", true, signedUp);
        Merchant m = store(u, signedUp, false);
        product(m, signedUp);
        order(m, OrderStatus.DELIVERED, signedUp.plusDays(days));
    }

    private User owner(String tag, boolean verified, LocalDateTime createdAt) {
        return owner(tag, verified, createdAt, UserRole.MERCHANT);
    }

    private User owner(String tag, boolean verified, LocalDateTime createdAt, UserRole role) {
        long n = UNIQ.incrementAndGet();
        User u = new User(tag + " Owner " + n, "fu-" + n + "-" + System.nanoTime() + "@test.com", "x", role);
        u.setVerified(verified);
        ReflectionTestUtils.setField(u, "createdAt", createdAt);
        return userRepository.save(u);
    }

    private Merchant store(User owner, LocalDateTime createdAt, boolean archived) {
        long n = UNIQ.incrementAndGet();
        Merchant m = new Merchant(owner, "Shop " + n, "fu-slug-" + n + "-" + System.nanoTime(), owner.getEmail(), "90000000");
        m.setCurrency("SGD");
        ReflectionTestUtils.setField(m, "createdAt", createdAt);
        if (archived) m.setArchivedAt(createdAt);
        return merchantRepository.save(m);
    }

    private Product product(Merchant m, LocalDateTime createdAt) {
        Product p = new Product(m, "Prod " + UNIQ.incrementAndGet(), "d", new BigDecimal("1.00"));
        p.setStock(5);
        p.setIsActive(true);
        p.setPreOrder(false);
        ReflectionTestUtils.setField(p, "createdAt", createdAt);
        return productRepository.save(p);
    }

    private Order order(Merchant m, OrderStatus status, LocalDateTime createdAt) {
        Order o = new Order(m, OrderType.PICKUP, "Cust", "90000000");
        o.setStatus(status);
        o.setTotalAmount(new BigDecimal("5.00"));
        ReflectionTestUtils.setField(o, "createdAt", createdAt);
        return orderRepository.save(o);
    }
}
