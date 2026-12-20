package com.manyorder.api.domain.admin;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.manyorder.api.domain.merchant.Merchant;
import com.manyorder.api.domain.merchant.MerchantRepository;
import com.manyorder.api.domain.order.OrderRepository;
import com.manyorder.api.domain.user.User;
import com.manyorder.api.domain.user.UserRepository;
import com.manyorder.api.domain.user.UserRole;

/**
 * "Owners who need help": one live view of where each owner is stuck, with the decisions (snooze
 * or done) the admin has recorded. Nothing about a stage is stored. Every owner is placed in
 * exactly one stage from one cohort scan, the appears-after thresholds and decisions decide what
 * shows, and the counts are derived from the same computed set as the rows, so a chip or tab
 * count always equals the list it opens.
 */
@Service
public class FollowupService {

    private static final List<FollowupStage> OWNER_STAGES =
            List.of(FollowupStage.NO_SHOP, FollowupStage.NO_PRODUCTS, FollowupStage.NO_ORDERS, FollowupStage.WENT_QUIET);
    /** The chips, in order: the owner stages plus the shop-level orders-waiting alert. */
    private static final List<FollowupStage> LIST_STAGES = List.of(
            FollowupStage.NO_SHOP, FollowupStage.NO_PRODUCTS, FollowupStage.NO_ORDERS,
            FollowupStage.WENT_QUIET, FollowupStage.ORDERS_WAITING);

    private static final List<String> MERCHANT_CONTACT_ACTIONS = List.of("REMIND_OWNER", "CONTACT_WHATSAPP");
    private static final List<String> USER_CONTACT_ACTIONS = List.of("REMIND_SIGNUP", "CONTACT_WHATSAPP");

    private final UserRepository userRepository;
    private final MerchantRepository merchantRepository;
    private final OrderRepository orderRepository;
    private final AdminAuditLogRepository auditLogRepository;
    private final AdminAuditService auditService;
    private final FollowupDecisionRepository decisionRepository;

    public FollowupService(UserRepository userRepository, MerchantRepository merchantRepository,
                           OrderRepository orderRepository, AdminAuditLogRepository auditLogRepository,
                           AdminAuditService auditService, FollowupDecisionRepository decisionRepository) {
        this.userRepository = userRepository;
        this.merchantRepository = merchantRepository;
        this.orderRepository = orderRepository;
        this.auditLogRepository = auditLogRepository;
        this.auditService = auditService;
        this.decisionRepository = decisionRepository;
    }

    // --- read side ---

    /** One computed snapshot shared by the list and the summary, so they can never disagree. */
    private record Computed(List<Item> items, Map<FollowupStage, Long> rawStageCounts,
                            long totalOwners, long selling, List<FollowupOwnerRow> cohort) {}

    /** An item as it stands this request: its stage, waiting, contact and decision. */
    private record Item(FollowupSubjectType subjectType, long subjectId, Long ownerUserId, String name,
                        String email, String phone, Long shopId, String shopName, FollowupStage stage,
                        LocalDateTime anchorAt, long waitingDays, LocalDateTime signedUpAt,
                        boolean emailConfirmed, LocalDateTime lastContactAt, FollowupDecision decision) {}

    private enum Tab { OPEN, SNOOZED, DONE }

    // Read only transaction so computeAll can read each waiting shop's lazy owner
    // (name, email, phone, verified) within an open session, which open-in-view off
    // no longer provides.
    @Transactional(readOnly = true)
    public FollowupsPage list(String tab, String stageKey, String q, int page, int size) {
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        Computed c = computeAll(now);
        Tab wantTab = parseTab(tab);
        FollowupStage wantStage = FollowupStage.fromKey(stageKey);
        String needle = q == null ? "" : q.trim().toLowerCase(Locale.ROOT);

        // Items in the chosen tab, after search. The chips filter further by stage.
        List<Item> inTab = c.items.stream()
                .filter(i -> tabOf(i, now) == wantTab)
                .filter(i -> matches(i, needle))
                .sorted(Comparator.comparing(Item::anchorAt))
                .toList();

        Map<String, Long> stageCounts = stageCounts(inTab);
        Map<String, Long> tabCounts = tabCounts(c.items, now, needle);

        List<Item> filtered = wantStage == null ? inTab
                : inTab.stream().filter(i -> i.stage() == wantStage).toList();

        int from = Math.max(0, page - 1) * size;
        int to = Math.min(filtered.size(), from + size);
        List<FollowupRow> rows = (from >= filtered.size() ? List.<Item>of() : filtered.subList(from, to))
                .stream().map(this::toRow).toList();
        int totalPages = size <= 0 ? 0 : (int) Math.ceil(filtered.size() / (double) size);
        return new FollowupsPage(stageCounts, tabCounts, rows, filtered.size(), totalPages, Math.max(1, page));
    }

    @Transactional(readOnly = true)
    public FollowupSummary summary(LocalDateTime windowFrom, LocalDateTime windowTo) {
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        Computed c = computeAll(now);
        List<Item> open = c.items.stream()
                .filter(i -> tabOf(i, now) == Tab.OPEN)
                .sorted(Comparator.comparing(Item::anchorAt))
                .toList();
        Map<String, Long> stageCounts = stageCounts(open);
        Map<String, Long> tabCounts = tabCounts(c.items, now, "");
        List<FollowupRow> top = open.stream().limit(5).map(this::toRow).toList();
        Long median = medianDaysToFirstOrder(c.cohort, windowFrom, windowTo);
        return new FollowupSummary(stageCounts, tabCounts, c.selling, c.totalOwners, median, top);
    }

    /** The raw stage of every subject owner, ignoring thresholds and decisions. Exposed so the
     *  exclusivity property (the stages plus selling partition the owners) can be checked. */
    @Transactional(readOnly = true)
    public Map<FollowupStage, Long> rawStageCounts() {
        return computeAll(LocalDateTime.now(ZoneOffset.UTC)).rawStageCounts();
    }

    private Computed computeAll(LocalDateTime now) {
        List<FollowupOwnerRow> cohort = userRepository.findFollowupCohort(UserRole.MERCHANT);

        // Decisions and contact times, each loaded once.
        Map<DecisionKey, FollowupDecision> decisions = new HashMap<>();
        for (FollowupDecision d : decisionRepository.findAll()) {
            decisions.put(new DecisionKey(d.getSubjectType(), d.getSubjectId(), d.getStage()), d);
        }
        Contacts contacts = loadContacts();

        Map<FollowupStage, Long> raw = new EnumMap<>(FollowupStage.class);
        for (FollowupStage s : FollowupStage.values()) raw.put(s, 0L);
        long totalOwners = 0;
        long selling = 0;

        List<Long> shownOwnerIds = new ArrayList<>();
        List<OwnerAt> shownOwners = new ArrayList<>();
        for (FollowupOwnerRow r : cohort) {
            // Ignore an owner whose every shop is deleted; keep those with a live shop or none.
            if (r.getShopsTotal() > 0 && r.getShopsLive() == 0) continue;
            totalOwners++;
            FollowupStage stage = ownerStage(r, now);
            raw.merge(stage, 1L, Long::sum);
            if (stage == FollowupStage.SELLING) { selling++; continue; }
            LocalDateTime anchor = anchorFor(r, stage);
            long waiting = daysBetween(anchor, now);
            if (waiting < FollowupPolicy.appearsAfterDays(stage)) continue; // not old enough to show yet
            shownOwners.add(new OwnerAt(r, stage, anchor, waiting));
            shownOwnerIds.add(r.getUserId());
        }

        // Most recent live shop per shown owner, for the Shop column and Open shop.
        Map<Long, EarliestShopRef> latestShop = new HashMap<>();
        if (!shownOwnerIds.isEmpty()) {
            for (EarliestShopRef s : merchantRepository.findLatestLiveShopPerOwner(shownOwnerIds)) {
                latestShop.putIfAbsent(s.getOwnerId(), s);
            }
        }

        List<Item> items = new ArrayList<>();
        for (OwnerAt o : shownOwners) {
            FollowupOwnerRow r = o.row();
            EarliestShopRef shop = latestShop.get(r.getUserId());
            FollowupDecision d = decisions.get(new DecisionKey(FollowupSubjectType.OWNER, r.getUserId(), o.stage().key()));
            LocalDateTime contact = contacts.forOwner(r.getUserId());
            items.add(new Item(FollowupSubjectType.OWNER, r.getUserId(), r.getUserId(), r.getName(), r.getEmail(),
                    r.getPhone(), shop == null ? null : shop.getId(), shop == null ? null : shop.getName(),
                    o.stage(), o.anchor(), o.waiting(), r.getSignedUpAt(), r.getVerified(), contact, d));
        }

        // Shop-level orders-waiting alert, one item per shop with a pending order past the rule.
        items.addAll(ordersWaitingItems(now, decisions, contacts));

        return new Computed(items, raw, totalOwners, selling, cohort);
    }

    private List<Item> ordersWaitingItems(LocalDateTime now, Map<DecisionKey, FollowupDecision> decisions,
                                          Contacts contacts) {
        LocalDateTime cutoff = now.minusHours(FollowupPolicy.ORDER_WAITING_HOURS);
        // Oldest pending order first, so the first time we see a shop is its oldest waiting order.
        Map<Long, LocalDateTime> oldestByShop = new LinkedHashMap<>();
        for (OrderRepository.WaitingOrderRow w : orderRepository.findOrdersWaitingSince(cutoff, Pageable.unpaged())) {
            oldestByShop.putIfAbsent(w.getMerchantId(), w.getCreatedAt());
        }
        if (oldestByShop.isEmpty()) return List.of();
        Map<Long, Merchant> shops = new HashMap<>();
        merchantRepository.findAllById(oldestByShop.keySet()).forEach(m -> shops.put(m.getId(), m));

        List<Item> out = new ArrayList<>();
        for (Map.Entry<Long, LocalDateTime> e : oldestByShop.entrySet()) {
            Merchant m = shops.get(e.getKey());
            if (m == null || m.getArchivedAt() != null) continue; // a since-removed shop is not shown
            User owner = m.getOwner();
            LocalDateTime anchor = e.getValue();
            FollowupDecision d = decisions.get(new DecisionKey(FollowupSubjectType.SHOP, m.getId(), FollowupStage.ORDERS_WAITING.key()));
            out.add(new Item(FollowupSubjectType.SHOP, m.getId(), owner == null ? null : owner.getId(),
                    owner == null ? m.getName() : owner.getFullName(), owner == null ? null : owner.getEmail(),
                    owner == null ? null : owner.getPhone(), m.getId(), m.getName(), FollowupStage.ORDERS_WAITING,
                    anchor, daysBetween(anchor, now), owner == null ? null : owner.getCreatedAt(),
                    owner != null && owner.isVerified(), contacts.forShop(m.getId()), d));
        }
        return out;
    }

    /** The owner's stage, strictly by their most advanced non-deleted shop. */
    private static FollowupStage ownerStage(FollowupOwnerRow r, LocalDateTime now) {
        if (r.getShopsLive() == 0) return FollowupStage.NO_SHOP;
        if (r.getFirstProductAt() == null) return FollowupStage.NO_PRODUCTS;
        if (r.getLastOrderAt() == null) return FollowupStage.NO_ORDERS;
        boolean recent = r.getLastOrderAt().isAfter(now.minusDays(FollowupPolicy.QUIET_AFTER_DAYS));
        return recent ? FollowupStage.SELLING : FollowupStage.WENT_QUIET;
    }

    private static LocalDateTime anchorFor(FollowupOwnerRow r, FollowupStage stage) {
        return switch (stage) {
            case NO_SHOP -> r.getSignedUpAt();
            case NO_PRODUCTS -> r.getFirstShopAt();
            case NO_ORDERS -> r.getFirstProductAt();
            case WENT_QUIET -> r.getLastOrderAt();
            default -> r.getSignedUpAt();
        };
    }

    private static long daysBetween(LocalDateTime from, LocalDateTime now) {
        if (from == null) return 0;
        long d = ChronoUnit.DAYS.between(from, now);
        return Math.max(0, d);
    }

    private Tab tabOf(Item i, LocalDateTime now) {
        FollowupDecision d = i.decision();
        if (d == null) return Tab.OPEN;
        if (d.getStatus() == FollowupStatus.DONE) return Tab.DONE;
        if (d.getStatus() == FollowupStatus.SNOOZED && d.getSnoozedUntil() != null && d.getSnoozedUntil().isAfter(now)) {
            return Tab.SNOOZED;
        }
        return Tab.OPEN; // an expired snooze is open again
    }

    private static boolean matches(Item i, String needle) {
        if (needle.isEmpty()) return true;
        return contains(i.name(), needle) || contains(i.email(), needle) || contains(i.shopName(), needle);
    }

    private static boolean contains(String s, String needle) {
        return s != null && s.toLowerCase(Locale.ROOT).contains(needle);
    }

    private Map<String, Long> stageCounts(List<Item> items) {
        Map<String, Long> m = new LinkedHashMap<>();
        for (FollowupStage s : LIST_STAGES) m.put(s.key(), 0L);
        for (Item i : items) m.merge(i.stage().key(), 1L, Long::sum);
        m.put("all", (long) items.size());
        return m;
    }

    private Map<String, Long> tabCounts(List<Item> all, LocalDateTime now, String needle) {
        long open = 0, snoozed = 0, done = 0;
        for (Item i : all) {
            if (!matches(i, needle)) continue;
            switch (tabOf(i, now)) {
                case OPEN -> open++;
                case SNOOZED -> snoozed++;
                case DONE -> done++;
            }
        }
        Map<String, Long> m = new LinkedHashMap<>();
        m.put("open", open);
        m.put("snoozed", snoozed);
        m.put("done", done);
        return m;
    }

    private FollowupRow toRow(Item i) {
        FollowupDecision d = i.decision();
        String status = d == null ? null : switch (d.getStatus()) {
            case DONE -> "done";
            case SNOOZED -> "snoozed";
        };
        // An expired snooze reads as open, so hide its stale decision fields.
        boolean expiredSnooze = d != null && d.getStatus() == FollowupStatus.SNOOZED
                && (d.getSnoozedUntil() == null || !d.getSnoozedUntil().isAfter(LocalDateTime.now(ZoneOffset.UTC)));
        if (expiredSnooze) status = null;
        return new FollowupRow(
                i.subjectType() == FollowupSubjectType.OWNER ? "owner" : "shop",
                i.subjectId(), i.ownerUserId(), i.name(), i.email(), i.phone(), i.shopId(), i.shopName(),
                i.stage().key(), i.waitingDays(), iso(i.lastContactAt()), i.emailConfirmed(), iso(i.signedUpAt()),
                status, (status == null || d == null) ? null : iso(d.getSnoozedUntil()),
                (status == null || d == null) ? null : iso(d.getUpdatedAt()));
    }

    private Long medianDaysToFirstOrder(List<FollowupOwnerRow> cohort, LocalDateTime from, LocalDateTime to) {
        List<Long> days = new ArrayList<>();
        for (FollowupOwnerRow r : cohort) {
            LocalDateTime signed = r.getSignedUpAt();
            LocalDateTime first = r.getFirstOrderAt();
            if (signed == null || first == null) continue;
            if (from != null && signed.isBefore(from)) continue;
            if (to != null && !signed.isBefore(to)) continue;
            days.add(Math.max(0, ChronoUnit.DAYS.between(signed, first)));
        }
        if (days.isEmpty()) return null;
        days.sort(Comparator.naturalOrder());
        int n = days.size();
        if (n % 2 == 1) return days.get(n / 2);
        return Math.round((days.get(n / 2 - 1) + days.get(n / 2)) / 2.0);
    }

    // --- write side ---

    @Transactional
    public void snooze(User admin, FollowupSubjectType subjectType, Long subjectId, String stageKey, int days) {
        if (!FollowupPolicy.SNOOZE_DAYS.contains(days)) {
            throw new IllegalArgumentException("Snooze must be one of " + FollowupPolicy.SNOOZE_DAYS + " days.");
        }
        requireStage(stageKey);
        LocalDateTime until = LocalDateTime.now(ZoneOffset.UTC).plusDays(days);
        upsert(subjectType, subjectId, stageKey, FollowupStatus.SNOOZED, until, admin.getId());
        // Record the stage and how long, so the Activity feed can say "Snoozed ... for 7 days".
        audit(admin, "FOLLOWUP_SNOOZE", subjectType, subjectId, stageKey + " " + days);
    }

    @Transactional
    public void markDone(User admin, FollowupSubjectType subjectType, Long subjectId, String stageKey) {
        requireStage(stageKey);
        upsert(subjectType, subjectId, stageKey, FollowupStatus.DONE, null, admin.getId());
        audit(admin, "FOLLOWUP_DONE", subjectType, subjectId, stageKey);
    }

    @Transactional
    public void reopen(User admin, FollowupSubjectType subjectType, Long subjectId, String stageKey) {
        requireStage(stageKey);
        decisionRepository.findBySubjectTypeAndSubjectIdAndStage(subjectType, subjectId, stageKey)
                .ifPresent(decisionRepository::delete);
        audit(admin, "FOLLOWUP_REOPEN", subjectType, subjectId, stageKey);
    }

    @Transactional
    public void logContact(User admin, FollowupSubjectType subjectType, Long subjectId) {
        // Record the WhatsApp open so "Last contact" is truthful, keyed the same way contacts
        // are read: a shop by its merchant id, an owner by their user id.
        record(admin, "CONTACT_WHATSAPP", subjectType, subjectId, "whatsapp");
    }

    private void upsert(FollowupSubjectType subjectType, Long subjectId, String stageKey,
                        FollowupStatus status, LocalDateTime snoozedUntil, Long adminId) {
        Optional<FollowupDecision> existing =
                decisionRepository.findBySubjectTypeAndSubjectIdAndStage(subjectType, subjectId, stageKey);
        if (existing.isPresent()) {
            existing.get().update(status, snoozedUntil, adminId);
            decisionRepository.save(existing.get());
        } else {
            decisionRepository.save(new FollowupDecision(subjectType, subjectId, stageKey, status, snoozedUntil, adminId));
        }
    }

    private void audit(User admin, String action, FollowupSubjectType subjectType, Long subjectId, String detail) {
        record(admin, action, subjectType, subjectId, detail);
    }

    /**
     * The one place every follow-up action is recorded, so no caller can forget the snapshots.
     * It saves the shop name as storeName when the subject is a shop, and the owner's full name
     * (falling back to their email) as targetLabel, so the Activity feed names who it was for
     * even after a later rename or removal.
     */
    private void record(User admin, String action, FollowupSubjectType subjectType, Long subjectId, String detail) {
        if (subjectType == FollowupSubjectType.SHOP) {
            Merchant m = merchantRepository.findById(subjectId).orElse(null);
            String storeName = m == null ? null : m.getName();
            String ownerLabel = m == null ? null : ownerLabel(m.getOwner());
            auditService.record(admin, action, "MERCHANT", subjectId, subjectId, detail, null, storeName, ownerLabel);
        } else {
            String ownerLabel = userRepository.findById(subjectId).map(FollowupService::ownerLabel).orElse(null);
            auditService.record(admin, action, "USER", subjectId, null, detail, null, null, ownerLabel);
        }
    }

    /** The owner's full name, or their email when the name is missing, for the feed. */
    private static String ownerLabel(User u) {
        if (u == null) return null;
        String name = u.getFullName();
        return (name != null && !name.isBlank()) ? name : u.getEmail();
    }

    private static void requireStage(String stageKey) {
        if (FollowupStage.fromKey(stageKey) == null) {
            throw new IllegalArgumentException("Unknown stage: " + stageKey);
        }
    }

    private static Tab parseTab(String tab) {
        if (tab == null) return Tab.OPEN;
        return switch (tab.trim().toLowerCase(Locale.ROOT)) {
            case "snoozed" -> Tab.SNOOZED;
            case "done" -> Tab.DONE;
            default -> Tab.OPEN;
        };
    }

    private static String iso(LocalDateTime utc) {
        return utc == null ? null : utc.atOffset(ZoneOffset.UTC).toInstant().toString();
    }

    private record DecisionKey(FollowupSubjectType subjectType, Long subjectId, String stage) {}

    private record OwnerAt(FollowupOwnerRow row, FollowupStage stage, LocalDateTime anchor, long waiting) {}

    /** Last-contact times, read once and applied in memory. */
    private final class Contacts {
        private final Map<Long, LocalDateTime> byMerchant;
        private final Map<Long, LocalDateTime> byUser;
        private final Map<Long, LocalDateTime> ownerViaShops;

        Contacts(Map<Long, LocalDateTime> byMerchant, Map<Long, LocalDateTime> byUser,
                 Map<Long, LocalDateTime> ownerViaShops) {
            this.byMerchant = byMerchant;
            this.byUser = byUser;
            this.ownerViaShops = ownerViaShops;
        }

        LocalDateTime forShop(Long merchantId) { return byMerchant.get(merchantId); }

        LocalDateTime forOwner(Long ownerId) { return max(byUser.get(ownerId), ownerViaShops.get(ownerId)); }
    }

    private Contacts loadContacts() {
        Map<Long, LocalDateTime> byMerchant = new HashMap<>();
        for (Object[] row : auditLogRepository.latestByActionsPerMerchant(MERCHANT_CONTACT_ACTIONS)) {
            byMerchant.put((Long) row[0], (LocalDateTime) row[1]);
        }
        Map<Long, LocalDateTime> byUser = new HashMap<>();
        for (Object[] row : auditLogRepository.latestByActionsPerUserTarget(USER_CONTACT_ACTIONS)) {
            byUser.put((Long) row[0], (LocalDateTime) row[1]);
        }
        // A reminder to a shop owner counts as contacting that owner: fold each shop's contact
        // into its owner, keeping the most recent.
        Map<Long, LocalDateTime> ownerViaShops = new HashMap<>();
        if (!byMerchant.isEmpty()) {
            for (ShopOwnerRef pair : merchantRepository.findLiveShopOwnerPairs()) {
                LocalDateTime when = byMerchant.get(pair.getId());
                if (when != null) ownerViaShops.merge(pair.getOwnerId(), when, FollowupService::max);
            }
        }
        return new Contacts(byMerchant, byUser, ownerViaShops);
    }

    private static LocalDateTime max(LocalDateTime a, LocalDateTime b) {
        if (a == null) return b;
        if (b == null) return a;
        return a.isAfter(b) ? a : b;
    }
}
