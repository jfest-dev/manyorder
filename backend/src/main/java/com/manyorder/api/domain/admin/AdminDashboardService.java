package com.manyorder.api.domain.admin;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;

import com.manyorder.api.domain.admin.AdminDashboardResponse.CurrencySales;
import com.manyorder.api.domain.admin.AdminDashboardResponse.DailyPoint;
import com.manyorder.api.domain.admin.AdminDashboardResponse.Entity;
import com.manyorder.api.domain.admin.AdminDashboardResponse.Happened;
import com.manyorder.api.domain.admin.AdminDashboardResponse.OrderRow;
import com.manyorder.api.domain.admin.AdminDashboardResponse.RightNow;
import com.manyorder.api.domain.admin.AdminDashboardResponse.StoreRow;
import com.manyorder.api.domain.admin.AdminDashboardResponse.Trend;
import com.manyorder.api.domain.admin.AdminMetricsRange.Window;
import com.manyorder.api.domain.authevent.AuthEventRepository;
import com.manyorder.api.domain.authevent.AuthEventType;
import com.manyorder.api.domain.merchant.MerchantRepository;
import com.manyorder.api.domain.order.OrderFactRow;
import com.manyorder.api.domain.order.OrderRepository;
import com.manyorder.api.domain.order.OrderStatus;
import com.manyorder.api.domain.order.PaymentStatus;
import com.manyorder.api.domain.user.UserRepository;
import com.manyorder.api.domain.user.UserRole;

/**
 * Read side of the redesigned admin dashboard. Everything is grouped from a single order
 * range-scan plus a handful of counts and small named lists; nothing loops per store. The
 * admin never writes here. All the thresholds for "needs action" live as named constants
 * below, in one place.
 */
@Service
public class AdminDashboardService {

    /** A sale is a paid order that is not cancelled, whatever its order status. */
    private static boolean isSale(OrderFactRow r) {
        return r.getPaymentStatus() == PaymentStatus.PAID && r.getStatus() != OrderStatus.CANCELLED;
    }

    /** The daily chart series is omitted (empty) for windows longer than this, matching the
     *  analytics byDay cap, so the response never carries an unbounded list. */
    private static final long MAX_DAILY_SERIES_DAYS = 400;

    private static final int LATEST_ORDERS_LIMIT = 10;
    private static final int LIST_LIMIT = 50;

    private final OrderRepository orderRepository;
    private final MerchantRepository merchantRepository;
    private final UserRepository userRepository;
    private final AuthEventRepository authEventRepository;
    private final FollowupService followupService;

    public AdminDashboardService(OrderRepository orderRepository, MerchantRepository merchantRepository,
                                 UserRepository userRepository, AuthEventRepository authEventRepository,
                                 FollowupService followupService) {
        this.orderRepository = orderRepository;
        this.merchantRepository = merchantRepository;
        this.userRepository = userRepository;
        this.authEventRepository = authEventRepository;
        this.followupService = followupService;
    }

    public AdminDashboardResponse dashboard(String range, LocalDate from, LocalDate to) {
        boolean custom = (range != null && range.equalsIgnoreCase("custom")) || (from != null && to != null && (range == null || range.isBlank()));
        Window window;
        String label;
        if (custom) {
            window = AdminMetricsRange.resolveCustom(from, to);
            label = "custom";
        } else {
            // The screen opens on Today when nothing is chosen.
            String token = (range == null || range.isBlank()) ? "today" : range.trim().toLowerCase();
            window = AdminMetricsRange.resolve(AdminMetricsRange.parse(token), Instant.now());
            label = token;
        }

        Map<String, Long> timings = new LinkedHashMap<>();
        long t0 = System.nanoTime();

        long m0 = System.nanoTime();
        // Fetch the window's orders once and share them: the "what happened" figures and the
        // daily chart series read the same rows, so the chart can never disagree with the tiles.
        List<OrderFactRow> rows = orderRepository.findOrderFactsBetween(window.fromUtc(), window.toUtc());
        Happened happened = buildHappened(window, rows);
        timings.put("whatHappened", millis(m0));

        long mDaily = System.nanoTime();
        List<DailyPoint> daily = buildDaily(window, rows);
        timings.put("daily", millis(mDaily));

        long m1 = System.nanoTime();
        FollowupSummary followups = followupService.summary(window.fromUtc(), window.toUtc());
        timings.put("followups", millis(m1));

        long m3 = System.nanoTime();
        RightNow rightNow = buildRightNow();
        timings.put("rightNow", millis(m3));

        timings.put("total", millis(t0));
        // needsAction and dropOff are gone; empty lists keep an old cached frontend from crashing.
        return new AdminDashboardResponse(describe(label, window), happened, List.of(), List.of(),
                followups, rightNow, daily, timings);
    }

    // --- Section 1: what happened ---

    private Happened buildHappened(Window w, List<OrderFactRow> rows) {
        List<OrderFactRow> prevRows = w.hasPrevious()
                ? orderRepository.findOrderFactsBetween(w.prevFromUtc(), w.prevToUtc()) : List.of();

        Trend orders = new Trend(rows.size(), w.hasPrevious() ? (long) prevRows.size() : null);
        List<CurrencySales> sales = salesByCurrency(rows, prevRows, w.hasPrevious());

        long signUpsCur = userRepository.countByRoleAndCreatedAtGreaterThanEqualAndCreatedAtLessThan(UserRole.MERCHANT, w.fromUtc(), w.toUtc());
        Long signUpsPrev = w.hasPrevious() ? userRepository.countByRoleAndCreatedAtGreaterThanEqualAndCreatedAtLessThan(UserRole.MERCHANT, w.prevFromUtc(), w.prevToUtc()) : null;
        long signInsCur = authEventRepository.countDistinctUsers(AuthEventType.LOGIN, w.fromUtc(), w.toUtc());
        Long signInsPrev = w.hasPrevious() ? authEventRepository.countDistinctUsers(AuthEventType.LOGIN, w.prevFromUtc(), w.prevToUtc()) : null;

        return new Happened(orders, sales, new Trend(signUpsCur, signUpsPrev), new Trend(signInsCur, signInsPrev),
                allStores(rows), latestOrders(rows), signedUpList(w, signUpsCur));
    }

    /** One point per SGT calendar day in the window, counting orders from the same rows the
     *  "Orders" tile uses and merchant sign-ups with the same predicate as the "Signed up" tile,
     *  so the daily sums equal those two figures. Empty for windows over {@value
     *  #MAX_DAILY_SERIES_DAYS} days, matching the analytics byDay cap. */
    private List<DailyPoint> buildDaily(Window w, List<OrderFactRow> rows) {
        LocalDate first = sgtDate(w.fromUtc());
        LocalDate lastExclusive = sgtDate(w.toUtc());
        long days = ChronoUnit.DAYS.between(first, lastExclusive);
        if (days <= 0 || days > MAX_DAILY_SERIES_DAYS) return List.of();

        Map<LocalDate, long[]> perDay = new HashMap<>();
        for (OrderFactRow r : rows) {
            perDay.computeIfAbsent(sgtDate(r.getCreatedAt()), d -> new long[2])[0]++;
        }
        for (LocalDateTime createdAt : userRepository.findCreatedAtByRoleInRange(UserRole.MERCHANT, w.fromUtc(), w.toUtc())) {
            perDay.computeIfAbsent(sgtDate(createdAt), d -> new long[2])[1]++;
        }

        List<DailyPoint> out = new ArrayList<>((int) days);
        for (LocalDate d = first; d.isBefore(lastExclusive); d = d.plusDays(1)) {
            long[] v = perDay.get(d);
            out.add(new DailyPoint(d.toString(), v == null ? 0L : v[0], v == null ? 0L : v[1]));
        }
        return out;
    }

    /** The newest merchant sign-ups in the window (capped), each with their earliest shop if
     *  any, plus the true total. Two queries: the capped user rows, then one batched lookup of
     *  the earliest shop per owner. No per-user query. */
    private AdminDashboardResponse.SignedUpList signedUpList(Window w, long total) {
        var limit = PageRequest.of(0, LIST_LIMIT);
        List<SignedUpUserRef> users = userRepository.findSignedUpInRange(UserRole.MERCHANT, w.fromUtc(), w.toUtc(), limit);
        List<Long> ids = users.stream().map(SignedUpUserRef::getId).toList();
        Map<Long, EarliestShopRef> shopByOwner = new java.util.HashMap<>();
        if (!ids.isEmpty()) {
            for (EarliestShopRef s : merchantRepository.findEarliestShopPerOwner(ids)) {
                shopByOwner.putIfAbsent(s.getOwnerId(), s); // first wins on a rare timestamp tie
            }
        }
        List<AdminDashboardResponse.SignedUpRow> rows = users.stream().map(u -> {
            EarliestShopRef shop = shopByOwner.get(u.getId());
            return new AdminDashboardResponse.SignedUpRow(u.getId(), u.getName(), u.getEmail(),
                    shop == null ? null : shop.getId(), shop == null ? null : shop.getName(),
                    iso(u.getCreatedAt()));
        }).toList();
        return new AdminDashboardResponse.SignedUpList(total, rows);
    }

    private List<CurrencySales> salesByCurrency(List<OrderFactRow> rows, List<OrderFactRow> prevRows, boolean compare) {
        Map<String, BigDecimal> cur = revenueByCurrency(rows);
        Map<String, BigDecimal> prev = compare ? revenueByCurrency(prevRows) : Map.of();
        List<CurrencySales> out = new ArrayList<>();
        for (Map.Entry<String, BigDecimal> e : cur.entrySet()) {
            out.add(new CurrencySales(e.getKey(), e.getValue(), compare ? prev.getOrDefault(e.getKey(), BigDecimal.ZERO) : null));
        }
        return out;
    }

    private Map<String, BigDecimal> revenueByCurrency(List<OrderFactRow> rows) {
        Map<String, BigDecimal> m = new LinkedHashMap<>();
        for (OrderFactRow r : rows) {
            if (isSale(r)) {
                m.merge(r.getCurrency(), nz(r.getTotalAmount()), BigDecimal::add);
            }
        }
        return m;
    }

    /** Every shop that still exists, with its orders, sales and last order in the window
     *  (zeros when it had none), sorted by sales then name. The table always lists them all. */
    private List<StoreRow> allStores(List<OrderFactRow> rows) {
        Map<Long, long[]> count = new java.util.HashMap<>();
        Map<Long, BigDecimal> sales = new java.util.HashMap<>();
        Map<Long, LocalDateTime> last = new java.util.HashMap<>();
        for (OrderFactRow r : rows) {
            Long id = r.getMerchantId();
            count.computeIfAbsent(id, k -> new long[1])[0]++;
            if (isSale(r)) sales.merge(id, nz(r.getTotalAmount()), BigDecimal::add);
            last.merge(id, r.getCreatedAt(), (a, b) -> b.isAfter(a) ? b : a);
        }
        return merchantRepository.findByArchivedAtIsNull().stream()
                .map(m -> new StoreRow(m.getId(), m.getName(), m.getSlug(), m.getCurrency(),
                        count.getOrDefault(m.getId(), new long[1])[0],
                        sales.getOrDefault(m.getId(), BigDecimal.ZERO), iso(last.get(m.getId()))))
                .sorted(Comparator.comparing(StoreRow::sales).reversed()
                        .thenComparing(s -> s.name() == null ? "" : s.name(), String.CASE_INSENSITIVE_ORDER))
                .toList();
    }

    private List<OrderRow> latestOrders(List<OrderFactRow> rows) {
        return rows.stream()
                .sorted(Comparator.comparing(OrderFactRow::getCreatedAt).reversed())
                .limit(LATEST_ORDERS_LIMIT)
                .map(r -> new OrderRow(r.getId(), r.getMerchantId(), r.getMerchantName(), iso(r.getCreatedAt()),
                        nz(r.getTotalAmount()), r.getCurrency(), r.getStatus().name()))
                .toList();
    }

    // --- Section 4: right now ---

    private RightNow buildRightNow() {
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        var limit = PageRequest.of(0, LIST_LIMIT);
        List<Entity> active = merchantRepository.findActiveStores(limit).stream()
                .map(r -> new Entity("store", r.getId(), r.getName())).toList();
        List<Entity> suspended = merchantRepository.findSuspendedStores(limit).stream()
                .map(r -> new Entity("store", r.getId(), r.getName())).toList();
        List<Entity> protectedStores = merchantRepository.findProtectedStores(limit).stream()
                .map(r -> new Entity("store", r.getId(), r.getName())).toList();
        List<Entity> owners7 = ownerEntities(now.minusDays(7), now, limit);
        List<Entity> owners30 = ownerEntities(now.minusDays(30), now, limit);
        return new RightNow(
                merchantRepository.countByArchivedAtIsNullAndSuspendedAtIsNull(),
                merchantRepository.countBySuspendedAtIsNotNull(),
                // Protected counts only live shops, matching the Protected filter on the shops
                // list the tile opens (a protected shop that was deleted is not counted).
                merchantRepository.countByProtectedFromDeletionTrueAndArchivedAtIsNull(),
                authEventRepository.countDistinctUsers(AuthEventType.LOGIN, now.minusDays(7), now),
                authEventRepository.countDistinctUsers(AuthEventType.LOGIN, now.minusDays(30), now),
                active, suspended, protectedStores, owners7, owners30);
    }

    /** Names (capped) of owners who signed in within the range. */
    private List<Entity> ownerEntities(LocalDateTime from, LocalDateTime to, org.springframework.data.domain.Pageable limit) {
        List<Long> ids = authEventRepository.findDistinctUserIds(AuthEventType.LOGIN, from, to, limit);
        if (ids.isEmpty()) return List.of();
        return userRepository.findAllById(ids).stream()
                .map(u -> new Entity("user", u.getId(), u.getFullName())).toList();
    }

    // --- helpers ---

    private static AdminDashboardResponse.Window describe(String label, Window w) {
        return new AdminDashboardResponse.Window(label, sgtDate(w.fromUtc()).toString(), sgtDate(w.toUtc()).minusDays(1).toString(),
                iso(w.fromUtc()), iso(w.toUtc()),
                w.hasPrevious() ? iso(w.prevFromUtc()) : null, w.hasPrevious() ? iso(w.prevToUtc()) : null);
    }

    private static LocalDate sgtDate(LocalDateTime utc) {
        return utc.atOffset(ZoneOffset.UTC).atZoneSameInstant(AdminMetricsRange.SGT).toLocalDate();
    }

    private static String iso(LocalDateTime utc) {
        return utc == null ? null : utc.atOffset(ZoneOffset.UTC).toInstant().toString();
    }

    private static BigDecimal nz(BigDecimal v) { return v == null ? BigDecimal.ZERO : v; }

    private static long millis(long startNanos) { return (System.nanoTime() - startNanos) / 1_000_000; }
}
