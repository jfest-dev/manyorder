package com.manyorder.api.domain.admin;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.manyorder.api.domain.admin.AdminOverviewResponse.AttentionGroup;
import com.manyorder.api.domain.admin.AdminOverviewResponse.CurrencyValue;
import com.manyorder.api.domain.admin.AdminOverviewResponse.DayCount;
import com.manyorder.api.domain.admin.AdminOverviewResponse.NeedsAttention;
import com.manyorder.api.domain.admin.AdminOverviewResponse.NewStore;
import com.manyorder.api.domain.admin.AdminOverviewResponse.StoreRef;
import com.manyorder.api.domain.admin.AdminOverviewResponse.TopStore;

import com.manyorder.api.domain.customer.CustomerRepository;
import com.manyorder.api.domain.merchant.Merchant;
import com.manyorder.api.domain.merchant.MerchantRepository;
import com.manyorder.api.domain.order.OrderRepository;
import com.manyorder.api.domain.order.OrderStatus;
import com.manyorder.api.domain.product.ProductRepository;
import com.manyorder.api.domain.product.ProductService;
import com.manyorder.api.domain.user.User;
import com.manyorder.api.domain.user.UserRepository;
import com.manyorder.api.domain.user.UserRole;
import com.manyorder.api.security.StoreAccessService;

/** Read side of the Platform Admin surface: cross-merchant list, drill-down, and metrics. */
@Service
public class AdminMerchantService {

    /** Revenue counts only money that actually landed: completed + delivered orders. */
    private static final List<OrderStatus> REVENUE_STATUSES = List.of(OrderStatus.COMPLETED, OrderStatus.DELIVERED);

    private final MerchantRepository merchantRepository;
    private final ProductRepository productRepository;
    private final OrderRepository orderRepository;
    private final CustomerRepository customerRepository;
    private final AdminAuditLogRepository auditLogRepository;
    private final UserRepository userRepository;
    private final StoreAccessService storeAccessService;

    public AdminMerchantService(MerchantRepository merchantRepository,
                                ProductRepository productRepository,
                                OrderRepository orderRepository,
                                CustomerRepository customerRepository,
                                AdminAuditLogRepository auditLogRepository,
                                UserRepository userRepository,
                                StoreAccessService storeAccessService) {
        this.merchantRepository = merchantRepository;
        this.productRepository = productRepository;
        this.orderRepository = orderRepository;
        this.customerRepository = customerRepository;
        this.auditLogRepository = auditLogRepository;
        this.userRepository = userRepository;
        this.storeAccessService = storeAccessService;
    }

    @Transactional(readOnly = true)
    public List<AdminMerchantSummary> listMerchants() {
        Map<Long, BigDecimal> revenue = revenueByMerchant();
        return merchantRepository.findAllByOrderByCreatedAtDesc().stream()
                .map(m -> toSummary(m, revenue.getOrDefault(m.getId(), BigDecimal.ZERO))).toList();
    }

    /** Recorded revenue (completed and delivered) per merchant id, from one grouped query, so
     *  a listing shows and ranks by sales without a query per shop. */
    private Map<Long, BigDecimal> revenueByMerchant() {
        Map<Long, BigDecimal> m = new java.util.HashMap<>();
        for (var r : orderRepository.revenueByMerchant(REVENUE_STATUSES)) {
            m.put(r.getId(), r.getTotal() == null ? BigDecimal.ZERO : r.getTotal());
        }
        return m;
    }

    /**
     * The display labels older shops and the seeder saved, mapped to the codes the app now
     * stores. Keep the six in step with frontend/src/lib/storeFields.ts (BUSINESS_TYPES).
     * Keyed by the lower-cased label; a value that is not a known label (already a code, or
     * a genuine legacy value like "Retail") is returned unchanged.
     */
    private static final Map<String, String> BUSINESS_TYPE_LABEL_TO_CODE = Map.of(
            "fashion & apparel", "fashion",
            "food & beverage", "food",
            "electronics", "electronics",
            "beauty & cosmetics", "beauty",
            "home & living", "home",
            "other", "other");

    /** Treat a saved label and its code as the same value, so "Food & Beverage" and "food"
     *  are one entry and one filter. Case-insensitive; unknown values pass through. */
    static String normalizeBusinessType(String value) {
        if (value == null) return null;
        return BUSINESS_TYPE_LABEL_TO_CODE.getOrDefault(value.trim().toLowerCase(), value);
    }

    /** Distinct business-type values present across all stores (for the admin filter), with
     *  labels collapsed into their code so a label never shows as a second entry. */
    @Transactional(readOnly = true)
    public List<String> listBusinessTypes() {
        return merchantRepository.findDistinctBusinessTypes().stream()
                .map(AdminMerchantService::normalizeBusinessType)
                .distinct()
                .sorted(String.CASE_INSENSITIVE_ORDER)
                .toList();
    }

    /**
     * Filtered, sorted, paged merchants for the admin Merchants screen.
     * Search matches store name, slug, owner name and owner email (case-insensitive).
     * {@code sort} is one of newest (default), name, orders, latest; {@code page} is 1-based.
     */
    @Transactional(readOnly = true)
    public AdminMerchantPage searchMerchants(String q, String status, String currency,
                                             String businessType, String sort, int page, int size) {
        int pageSize = size < 1 ? 20 : size;
        String needle = q == null ? "" : q.trim().toLowerCase();

        List<Merchant> matched = merchantRepository.findAllByOrderByCreatedAtDesc().stream()
                .filter(m -> matches(m, needle, status, currency, businessType))
                .toList();

        // One grouped revenue query, used both for the sales sort and the Sales column, so the
        // comparator never queries per shop. "sales" ranks within one currency: the currency
        // filter (required by the UI for this sort) has already narrowed matched to one currency.
        Map<Long, BigDecimal> revenue = revenueByMerchant();

        Comparator<Merchant> order = switch (sort == null ? "" : sort) {
            case "name" -> Comparator.comparing(m -> m.getName() == null ? "" : m.getName().toLowerCase());
            case "orders" -> Comparator.comparingLong((Merchant m) -> orderRepository.countByMerchant(m)).reversed();
            case "latest" -> Comparator.comparing((Merchant m) -> orderRepository.findLastOrderAt(m),
                    Comparator.nullsLast(Comparator.reverseOrder()));
            case "sales" -> Comparator.comparing((Merchant m) -> revenue.getOrDefault(m.getId(), BigDecimal.ZERO)).reversed();
            default -> Comparator.comparing(Merchant::getCreatedAt,
                    Comparator.nullsLast(Comparator.reverseOrder())); // newest
        };
        List<Merchant> sorted = matched.stream().sorted(order).toList();

        long total = sorted.size();
        int totalPages = (int) Math.max(1, Math.ceil((double) total / pageSize));
        int current = Math.min(Math.max(page, 1), totalPages);
        int from = (current - 1) * pageSize;
        int to = (int) Math.min(from + (long) pageSize, total);
        List<AdminMerchantSummary> content = (from >= total ? List.<Merchant>of() : sorted.subList(from, to))
                .stream().map(m -> toSummary(m, revenue.getOrDefault(m.getId(), BigDecimal.ZERO))).toList();

        return new AdminMerchantPage(content, total, totalPages, current);
    }

    private boolean matches(Merchant m, String needle, String status, String currency, String businessType) {
        if (!needle.isEmpty()
                && !contains(m.getName(), needle)
                && !contains(m.getSlug(), needle)
                && !contains(m.getOwner().getFullName(), needle)
                && !contains(m.getOwner().getEmail(), needle)) {
            return false;
        }
        if (status != null && !status.isBlank() && !statusOf(m).equalsIgnoreCase(status)) return false;
        if (currency != null && !currency.isBlank() && !currency.equalsIgnoreCase(m.getCurrency())) return false;
        if (businessType != null && !businessType.isBlank()) {
            // Compare on the normalised value so picking "food" matches both a shop stored
            // as the code "food" and one stored as the label "Food & Beverage".
            String want = normalizeBusinessType(businessType);
            String have = normalizeBusinessType(m.getBusinessType());
            if (have == null || !want.equalsIgnoreCase(have)) return false;
        }
        return true;
    }

    private static boolean contains(String haystack, String lowerNeedle) {
        return haystack != null && haystack.toLowerCase().contains(lowerNeedle);
    }

    @Transactional(readOnly = true)
    public AdminMerchantSummary getMerchant(User admin, Long merchantId) {
        Merchant m = storeAccessService.requireStoreForAdmin(admin, merchantId);
        return toSummary(m, orderRepository.sumRevenue(m, REVENUE_STATUSES));
    }

    @Transactional(readOnly = true)
    public AdminMetricsResponse metrics() {
        return new AdminMetricsResponse(
                merchantRepository.count(),
                merchantRepository.countByArchivedAtIsNullAndSuspendedAtIsNull(),
                merchantRepository.countBySuspendedAtIsNotNull(),
                // Deleted counts archived shops that are not suspended, matching the status the
                // Deleted list shows (a suspended shop reads as Suspended, not Deleted), so
                // Active + Suspended + Deleted add up to the total shop count.
                merchantRepository.countByArchivedAtIsNotNullAndSuspendedAtIsNull(),
                orderRepository.count(),
                // Customers of live shops only, matching the Customers list (which lists live
                // shops), so the tile equals that list's customer total.
                customerRepository.countCustomersInShops(null),
                merchantRepository.countByCreatedAtAfter(LocalDateTime.now().minusDays(30)),
                userRepository.countByRole(UserRole.MERCHANT));
    }

    /** How many stores to sample per "Needs attention" category (true totals are counted separately). */
    private static final int ATTENTION_SAMPLE = 5;
    /** A floor timestamp standing in for "all time" in the value-by-currency query. */
    private static final LocalDateTime ALL_TIME = LocalDateTime.of(1970, 1, 1, 0, 0);

    @Transactional(readOnly = true)
    public AdminOverviewResponse overview() {
        LocalDateTime since30 = LocalDateTime.now().minusDays(30);

        List<CurrencyValue> value30 = orderRepository.valueByCurrencySince(REVENUE_STATUSES, since30).stream()
                .map(r -> new CurrencyValue(r.getCurrency(), r.getTotal(), r.getOrders())).toList();
        List<CurrencyValue> valueAll = orderRepository.valueByCurrencySince(REVENUE_STATUSES, ALL_TIME).stream()
                .map(r -> new CurrencyValue(r.getCurrency(), r.getTotal(), r.getOrders())).toList();

        List<TopStore> topStores = orderRepository.topStoresSince(REVENUE_STATUSES, since30, PageRequest.of(0, 5)).stream()
                .map(r -> new TopStore(r.getId(), r.getName(), r.getSlug(), r.getCurrency(), r.getOrders(), r.getValue()))
                .toList();

        PageRequest sample = PageRequest.of(0, ATTENTION_SAMPLE);
        NeedsAttention attention = new NeedsAttention(
                group(merchantRepository.countUnverifiedOwnerStores(),
                        merchantRepository.findUnverifiedOwnerStores(sample)),
                group(merchantRepository.countStoresWithoutProducts(),
                        merchantRepository.findStoresWithoutProducts(sample)),
                group(merchantRepository.countActiveStoresWithoutRecentOrders(since30),
                        merchantRepository.findActiveStoresWithoutRecentOrders(since30, sample)),
                group(merchantRepository.countBySuspendedAtIsNotNull(),
                        merchantRepository.findTop5BySuspendedAtIsNotNullOrderBySuspendedAtDesc()));

        List<NewStore> newest = merchantRepository.findTop5ByOrderByCreatedAtDesc().stream()
                .map(m -> new NewStore(m.getId(), m.getName(), m.getSlug(), m.getOwner().getFullName(), m.getCreatedAt()))
                .toList();

        List<AdminAuditLogResponse> actions = auditLogRepository.findTop5ByOrderByCreatedAtDesc().stream()
                .map(AdminAuditLogResponse::from).toList();

        return new AdminOverviewResponse(value30, valueAll, ordersPerDay(), topStores, attention, newest, actions);
    }

    /** Orders placed on each of the last 30 calendar days (zero-filled), bucketed in memory. */
    private List<DayCount> ordersPerDay() {
        LocalDate start = LocalDate.now().minusDays(29);
        Map<LocalDate, Long> counts = orderRepository.createdAtSince(start.atStartOfDay()).stream()
                .collect(Collectors.groupingBy(LocalDateTime::toLocalDate, Collectors.counting()));
        List<DayCount> days = new ArrayList<>(30);
        for (int i = 0; i < 30; i++) {
            LocalDate d = start.plusDays(i);
            days.add(new DayCount(d, counts.getOrDefault(d, 0L)));
        }
        return days;
    }

    private AttentionGroup group(long count, List<Merchant> items) {
        return new AttentionGroup(count,
                items.stream().map(m -> new StoreRef(m.getId(), m.getName(), m.getSlug())).toList());
    }

    @Transactional(readOnly = true)
    public AdminStoreDetailResponse getStoreDetail(User admin, Long merchantId) {
        Merchant m = storeAccessService.requireStoreForAdmin(admin, merchantId);
        User owner = m.getOwner();

        var ownerDto = new AdminStoreDetailResponse.Owner(
                owner.getFullName(), owner.getEmail(), owner.getPhone(), owner.isVerified(), owner.getCreatedAt());

        var profile = new AdminStoreDetailResponse.Profile(
                m.getEmail(), com.manyorder.api.domain.storeemailverification.StoreEmail.isVerified(m),
                m.getPhoneNumber(), m.getBusinessType(),
                m.getStreetAddress(), m.getCity(), m.getPostalCode(),
                m.getStoreDescription(), m.getOperatingHours(), m.getPaymentInstruction(),
                m.getFulfilmentMode(), m.getDeliveryFee(), m.getFreeDeliveryThreshold(),
                m.getThemeColor(), m.getLogoUrl(), m.isWhatsappVerified(),
                m.isNotifyNewOrderEmail(), m.isNotifyLowStockEmail(),
                m.isNotifyNewOrderWhatsapp(), m.isNotifyUrgentWhatsapp(),
                m.isItemNotesEnabled(), m.isProtectedFromDeletion(), m.getCreatedAt(), m.getSuspendedAt(),
                m.getArchivedAt(), m.getLastOrdersViewedAt());

        var activity = new AdminStoreDetailResponse.Activity(
                productRepository.countByMerchant(m),
                orderRepository.countByMerchant(m),
                customerRepository.countByMerchant(m),
                orderRepository.sumRevenue(m, REVENUE_STATUSES),
                m.getCurrency(),
                orderRepository.findLastOrderAt(m),
                productRepository.countByMerchantAndIsActiveTrueAndPreOrderFalseAndStockBetween(
                        m, 1, ProductService.LOW_STOCK_AT));

        List<AdminAuditLogResponse> recent = auditLogRepository
                .findTop20ByMerchantIdOrderByCreatedAtDesc(m.getId())
                .stream().map(AdminAuditLogResponse::from).toList();

        return new AdminStoreDetailResponse(
                m.getId(), m.getName(), m.getSlug(), statusOf(m), m.getCurrency(),
                ownerDto, profile, activity, recent);
    }

    private AdminMerchantSummary toSummary(Merchant m, BigDecimal sales) {
        return new AdminMerchantSummary(
                m.getId(), m.getName(), m.getSlug(),
                m.getOwner().getFullName(), m.getOwner().getEmail(),
                statusOf(m), m.getCurrency(), m.getCreatedAt(),
                productRepository.countByMerchant(m),
                orderRepository.countByMerchant(m),
                customerRepository.countByMerchant(m),
                orderRepository.countByMerchantAndCreatedAtGreaterThanEqual(m, LocalDateTime.now().minusDays(30)),
                orderRepository.findLastOrderAt(m),
                m.getArchivedAt(),
                m.isProtectedFromDeletion(),
                sales == null ? BigDecimal.ZERO : sales);
    }

    private String statusOf(Merchant m) {
        return m.isSuspended() ? "SUSPENDED" : m.isArchived() ? "ARCHIVED" : "ACTIVE";
    }

    /** Default and maximum page sizes for the admin orders and customers lists. */
    private static final int LIST_PAGE_SIZE = 25;
    private static final int LIST_MAX_SIZE = 100;

    /**
     * One page of orders across every store, newest first, filtered and paged in the
     * database. The date window is the shared admin range ({@code range}, or an explicit
     * {@code from}/{@code to} custom span). {@code q} matches the store name or an exact
     * order number; {@code status} narrows by order status (ignored when blank/unknown).
     */
    @Transactional(readOnly = true)
    public AdminOrdersPage searchOrders(String range, LocalDate from, LocalDate to,
                                        String q, String status, int page, int size) {
        int pageSize = size < 1 ? LIST_PAGE_SIZE : Math.min(size, LIST_MAX_SIZE);
        AdminMetricsRange.Window window = resolveWindow(range, from, to);
        String needle = q == null ? "" : q.trim().toLowerCase();
        Long orderId = parseOrderId(needle);
        String like = likePattern(needle);
        // No status selected means "any status": pass every status so the query always has
        // a typed, non-empty set (avoiding an untyped-parameter case on PostgreSQL).
        java.util.Set<OrderStatus> selected = parseStatuses(status);
        java.util.Collection<OrderStatus> statuses = selected.isEmpty()
                ? java.util.EnumSet.allOf(OrderStatus.class) : selected;

        org.springframework.data.domain.Page<com.manyorder.api.domain.order.Order> result =
                orderRepository.adminSearch(window.fromUtc(), window.toUtc(), statuses, like, orderId,
                        PageRequest.of(Math.max(0, page - 1), pageSize));

        List<AdminOrdersPage.Row> rows = result.getContent().stream()
                .map(o -> new AdminOrdersPage.Row(o.getId(), o.getMerchant().getId(), o.getMerchant().getName(),
                        o.getCreatedAt(), o.getTotalAmount(), o.getMerchant().getCurrency(), o.getStatus().name()))
                .toList();
        return new AdminOrdersPage(rows, result.getTotalElements(), result.getTotalPages(), result.getNumber() + 1,
                statusCounts(window, like, orderId));
    }

    /** Count per status within the range and search term, with every status present (0 when
     *  none), so the filter can show a count beside each option. Ignores the status
     *  selection, matching how facet counts work. */
    private Map<String, Long> statusCounts(AdminMetricsRange.Window window, String like, Long orderId) {
        Map<String, Long> counts = new java.util.LinkedHashMap<>();
        for (OrderStatus s : OrderStatus.values()) counts.put(s.name(), 0L);
        for (Object[] row : orderRepository.adminStatusCounts(window.fromUtc(), window.toUtc(), like, orderId)) {
            counts.put(((OrderStatus) row[0]).name(), (Long) row[1]);
        }
        return counts;
    }

    /** Parse the status filter, which may carry several comma-separated statuses. Unknown
     *  values are ignored; an empty result means "any status". */
    private static java.util.Set<OrderStatus> parseStatuses(String status) {
        java.util.Set<OrderStatus> out = java.util.EnumSet.noneOf(OrderStatus.class);
        if (status == null || status.isBlank()) return out;
        for (String part : status.split(",")) {
            OrderStatus s = parseStatus(part);
            if (s != null) out.add(s);
        }
        return out;
    }

    /**
     * One page of still-existing shops with their customer counts, paged in the database.
     * Shop-level only: never an individual customer's name, phone or email. {@code q}
     * matches the shop name.
     */
    @Transactional(readOnly = true)
    public AdminCustomersPage searchCustomers(String q, int page, int size) {
        int pageSize = size < 1 ? LIST_PAGE_SIZE : Math.min(size, LIST_MAX_SIZE);
        String needle = q == null ? "" : q.trim().toLowerCase();
        var result = merchantRepository.searchShopsWithCustomerCounts(likePattern(needle),
                PageRequest.of(Math.max(0, page - 1), pageSize));
        List<AdminCustomersPage.Row> rows = result.getContent().stream()
                .map(r -> new AdminCustomersPage.Row(r.getId(), r.getName(), r.getCustomerCount()))
                .toList();
        // Total customers across the live shops that match the search, so the list's headline
        // equals the Customers tile (which counts customers of live shops) when unfiltered.
        long totalCustomers = customerRepository.countCustomersInShops(likePattern(needle));
        return new AdminCustomersPage(rows, result.getTotalElements(), result.getTotalPages(), result.getNumber() + 1, totalCustomers);
    }

    /**
     * One page of merchant accounts (the admin owners list), newest signup first, each with
     * how many live shops it runs. Name, email, shop count and signup date only, never a
     * phone number. {@code q} matches the name or email. With no search its total equals the
     * Owners tile count ({@code userRepository.countByRole(MERCHANT)}).
     */
    @Transactional(readOnly = true)
    public AdminOwnersPage searchOwners(String q, int page, int size) {
        int pageSize = size < 1 ? LIST_PAGE_SIZE : Math.min(size, LIST_MAX_SIZE);
        String needle = q == null ? "" : q.trim().toLowerCase();
        var result = userRepository.searchOwnersWithShopCounts(UserRole.MERCHANT, likePattern(needle),
                PageRequest.of(Math.max(0, page - 1), pageSize));
        List<AdminOwnersPage.Row> rows = result.getContent().stream()
                .map(r -> new AdminOwnersPage.Row(r.getUserId(), r.getName(), r.getEmail(), r.getShopCount(), r.getSignedUpAt()))
                .toList();
        return new AdminOwnersPage(rows, result.getTotalElements(), result.getTotalPages(), result.getNumber() + 1);
    }

    /** Resolve the shared admin range to a UTC window (same rules as the dashboard). */
    private AdminMetricsRange.Window resolveWindow(String range, LocalDate from, LocalDate to) {
        boolean custom = (range != null && range.equalsIgnoreCase("custom"))
                || (from != null && to != null && (range == null || range.isBlank()));
        if (custom) {
            return AdminMetricsRange.resolveCustom(from, to);
        }
        String token = (range == null || range.isBlank()) ? "today" : range.trim().toLowerCase();
        return AdminMetricsRange.resolve(AdminMetricsRange.parse(token), java.time.Instant.now());
    }

    /** A case-folded LIKE pattern for a search term, or null when there is no term (so the
     *  query's {@code :like IS NULL} branch matches everything). The needle is already
     *  lower-cased. A rare literal % or _ in the term is treated as a wildcard, which is
     *  acceptable for a shop-name/order-number search. */
    private static String likePattern(String needle) {
        if (needle == null || needle.isEmpty()) return null;
        return "%" + needle + "%";
    }

    private static Long parseOrderId(String needle) {
        if (needle.isEmpty()) return null;
        String digits = needle.startsWith("#") ? needle.substring(1) : needle;
        try {
            return Long.parseLong(digits.trim());
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private static OrderStatus parseStatus(String status) {
        if (status == null || status.isBlank()) return null;
        try {
            return OrderStatus.valueOf(status.trim().toUpperCase());
        } catch (IllegalArgumentException e) {
            return null;
        }
    }
}
