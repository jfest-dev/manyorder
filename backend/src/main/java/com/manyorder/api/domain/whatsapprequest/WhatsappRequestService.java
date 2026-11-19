package com.manyorder.api.domain.whatsapprequest;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.manyorder.api.domain.merchant.CheckoutMode;
import com.manyorder.api.domain.merchant.Merchant;
import com.manyorder.api.domain.merchant.MerchantRepository;
import com.manyorder.api.domain.order.CreateMerchantOrderRequest;
import com.manyorder.api.domain.order.ModifierResolver;
import com.manyorder.api.domain.order.OrderResponse;
import com.manyorder.api.domain.order.OrderService;
import com.manyorder.api.domain.order.OrderType;
import com.manyorder.api.domain.product.Product;
import com.manyorder.api.domain.product.ProductRepository;

/**
 * The WhatsApp request flow, server side. A request is a lead, never an order: creating
 * one touches nothing but the whatsapp_requests table. The seller later converts it into
 * a real order through the normal manual-order path, which runs every normal check.
 */
@Service
public class WhatsappRequestService {

    /** A NEW request is valid for this long; after it the sweep expires then removes it. */
    static final Duration LIFETIME = Duration.ofDays(7);
    private static final int SWEEP_BATCH = 500;

    private final MerchantRepository merchantRepository;
    private final ProductRepository productRepository;
    private final WhatsappRequestRepository requestRepository;
    private final OrderService orderService;
    /** For the items JSON column. Self-contained so the service needs no ObjectMapper bean. */
    private static final ObjectMapper MAPPER = new ObjectMapper();

    public WhatsappRequestService(MerchantRepository merchantRepository,
                                  ProductRepository productRepository,
                                  WhatsappRequestRepository requestRepository,
                                  OrderService orderService) {
        this.merchantRepository = merchantRepository;
        this.productRepository = productRepository;
        this.requestRepository = requestRepository;
        this.orderService = orderService;
    }

    /** Build the seller response, deserialising the structured items (empty on any
     *  parse problem, so the row still renders). */
    private WhatsappRequestResponse toResponse(WhatsappRequest r) {
        List<WhatsappRequestItem> items;
        try {
            items = r.getItemsJson() == null ? List.of()
                    : MAPPER.readValue(r.getItemsJson(), new TypeReference<List<WhatsappRequestItem>>() {});
        } catch (Exception e) {
            items = List.of();
        }
        return WhatsappRequestResponse.of(r, items);
    }

    // ---- Customer side -----------------------------------------------------

    /** Read-only pre-check: reserves nothing, never throws for a business reason. */
    @Transactional(readOnly = true)
    public WhatsappPrecheckResponse precheck(WhatsappPrecheckRequest req) {
        Merchant merchant = merchantRepository.findById(req.getMerchantId()).orElse(null);
        if (merchant == null || merchant.isArchived() || merchant.isSuspended()) {
            return new WhatsappPrecheckResponse(false,
                    List.of("This store isn't taking orders right now."), BigDecimal.ZERO, null);
        }
        Resolved r = resolve(merchant, req.getFulfilmentMethod(), req.getItems(), true);
        return new WhatsappPrecheckResponse(r.reasons.isEmpty(), r.reasons, r.total, merchant.getCurrency());
    }

    /**
     * Persist a request (the storefront's background save). Idempotent per store by
     * refCode. Gated server-side by the store's checkout mode and the store having a
     * WhatsApp number, then validated like the pre-check (throwing).
     */
    @Transactional
    public WhatsappRequestResponse create(String slug, CreateWhatsappRequestRequest req) {
        Merchant merchant = merchantRepository.findBySlug(slug)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Store not found"));
        if (merchant.isArchived() || merchant.isSuspended()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Store not found");
        }
        if (!checkoutModeOf(merchant).allowsWhatsapp()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "This store isn't taking WhatsApp orders.");
        }
        if (merchant.getPhoneNumber() == null || merchant.getPhoneNumber().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "This store has no WhatsApp number.");
        }

        Resolved r = resolve(merchant, req.getFulfilmentMethod(), req.getItems(), false); // throws on invalid
        OrderType type = typeOf(req.getFulfilmentMethod());
        if (type == OrderType.DELIVERY && (req.getDeliveryAddress() == null || req.getDeliveryAddress().isBlank())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Please add a delivery address.");
        }

        String itemsJson;
        try {
            itemsJson = MAPPER.writeValueAsString(req.getItems());
        } catch (Exception e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Could not read the cart.");
        }
        String notes = combineNotes(req.getNotes(), req.getRequestedTime());

        // Save, keyed on the ref code, but distinguishing two cases that share a code:
        //  - a RETRY of the same request (same phone + items): return the stored row, so
        //    the background save is idempotent and never duplicates.
        //  - a genuine COLLISION (two customers happened to generate the same code): save
        //    under a fresh code and return it, so neither request is lost and the
        //    customer's WhatsApp opening (already done) is never affected.
        String ref = req.getRefCode().trim();
        for (int attempt = 0; attempt < 6; attempt++) {
            Optional<WhatsappRequest> existing = requestRepository.findByMerchantAndRefCode(merchant, ref);
            if (existing.isPresent()) {
                if (sameRequest(existing.get(), req, itemsJson)) {
                    return toResponse(existing.get());
                }
                ref = withSuffix(ref); // collision with a different request: move to a new code
                continue;
            }
            LocalDateTime now = LocalDateTime.now();
            WhatsappRequest wr = new WhatsappRequest(
                    merchant, ref, req.getCustomerName().trim(), req.getCustomerPhone().trim(),
                    type, type == OrderType.DELIVERY ? req.getDeliveryAddress().trim() : null,
                    notes, r.snapshot, itemsJson, r.total, merchant.getCurrency(), now, now.plus(LIFETIME));
            try {
                requestRepository.saveAndFlush(wr);
                return toResponse(wr);
            } catch (DataIntegrityViolationException race) {
                // A concurrent save took this ref between the check and the insert. Loop:
                // the next read returns it (retry) or moves on to a fresh code (collision).
                requestRepository.findByMerchantAndRefCode(merchant, ref);
            }
        }
        throw new ResponseStatusException(HttpStatus.CONFLICT, "Could not save the request. Please try again.");
    }

    /** True when a stored request is the same one being saved again (a retry), judged by
     *  the customer's phone and the exact items — not the ref code, which can collide. */
    private static boolean sameRequest(WhatsappRequest stored, CreateWhatsappRequestRequest req, String itemsJson) {
        String a = stored.getCustomerPhone() == null ? "" : stored.getCustomerPhone().replaceAll("\\s", "");
        String b = req.getCustomerPhone() == null ? "" : req.getCustomerPhone().trim().replaceAll("\\s", "");
        return a.equals(b) && java.util.Objects.equals(stored.getItemsJson(), itemsJson);
    }

    private static final String REF_SUFFIX_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
    private static final java.security.SecureRandom REF_RNG = new java.security.SecureRandom();

    /** Append a random unambiguous character, so a colliding code becomes a fresh one. */
    private static String withSuffix(String ref) {
        return ref + REF_SUFFIX_ALPHABET.charAt(REF_RNG.nextInt(REF_SUFFIX_ALPHABET.length()));
    }

    // ---- Order enrichment (shared by the merchant and admin order views) ---

    /** Fill in each order's originating WhatsApp request ref in one query, so an Orders
     *  list can show and search it. Orders not made from a request keep a null ref. */
    @Transactional(readOnly = true)
    public void attachRefs(Merchant merchant, List<OrderResponse> responses) {
        if (responses.isEmpty()) return;
        List<Long> orderIds = responses.stream().map(OrderResponse::getId).toList();
        java.util.Map<Long, String> refByOrderId = requestRepository
                .findRefCodesByConvertedOrderIds(merchant, orderIds).stream()
                .filter(row -> row[0] != null && row[1] != null)
                .collect(java.util.stream.Collectors.toMap(row -> (Long) row[0], row -> (String) row[1], (a, b) -> a));
        for (OrderResponse r : responses) {
            String ref = refByOrderId.get(r.getId());
            if (ref != null) r.setWhatsappRef(ref);
        }
    }

    /** Fill in one order's originating WhatsApp request ref, if it came from a request. */
    @Transactional(readOnly = true)
    public void attachRef(Merchant merchant, OrderResponse response) {
        requestRepository.findByMerchantAndConvertedOrderId(merchant, response.getId())
                .ifPresent(r -> response.setWhatsappRef(r.getRefCode()));
    }

    // ---- Seller side -------------------------------------------------------

    @Transactional(readOnly = true)
    public List<WhatsappRequestResponse> list(Merchant merchant, WhatsappRequestStatus status) {
        return requestRepository.findByMerchantAndStatusOrderByCreatedAtDesc(merchant, status)
                .stream().map(this::toResponse).toList();
    }

    @Transactional(readOnly = true)
    public long countNew(Merchant merchant) {
        return requestRepository.countByMerchantAndStatus(merchant, WhatsappRequestStatus.NEW);
    }

    /** "Never opened Orders" (null) → everything since counts; a far-past stand-in keeps
     *  the query parameter typed, matching the new-orders badge. */
    private static final LocalDateTime NEVER_VIEWED = LocalDateTime.of(1970, 1, 1, 0, 0);

    /**
     * How many NEW WhatsApp requests arrived since the seller last opened this store's
     * Orders screen — for the sidebar "new" dot, alongside the unseen-orders count. Uses
     * the same "last opened Orders" moment as the orders badge, so opening Orders clears
     * both. Returns 0 for a store that does not take WhatsApp orders, so an App-only store
     * never shows the dot for requests.
     */
    @Transactional(readOnly = true)
    public long unseenRequestCount(Merchant merchant) {
        if (!checkoutModeOf(merchant).allowsWhatsapp()) return 0;
        LocalDateTime since = merchant.getLastOrdersViewedAt() != null
                ? merchant.getLastOrdersViewedAt()
                : NEVER_VIEWED;
        return requestRepository.countByMerchantAndStatusAndCreatedAtAfter(merchant, WhatsappRequestStatus.NEW, since);
    }

    @Transactional
    public void dismiss(Merchant merchant, Long id) {
        WhatsappRequest wr = requireNew(merchant, id);
        wr.setStatus(WhatsappRequestStatus.DISMISSED);
    }

    /**
     * Turn a request into a real order through the normal manual-order path (every
     * normal check runs, stock is drawn down), then mark the request CONVERTED. All in
     * one transaction: if a check fails the order is not created and the request stays
     * NEW. A provenance note is prepended so the order records where it came from.
     */
    @Transactional
    public OrderResponse convert(Merchant merchant, Long id, CreateMerchantOrderRequest body) {
        WhatsappRequest wr = requireNew(merchant, id);
        body.setNotes(provenanceNote(wr, body) + (blank(body.getNotes()) ? "" : "\n\n" + body.getNotes().trim()));
        OrderResponse order = orderService.createMerchantOrder(merchant, body); // runs normal checks; may throw
        wr.setStatus(WhatsappRequestStatus.CONVERTED);
        wr.setConvertedOrderId(order.getId());
        return order;
    }

    private String provenanceNote(WhatsappRequest wr, CreateMerchantOrderRequest body) {
        return "Created from request " + wr.getRefCode()
                + ". The customer first asked for: " + wr.getItemsSnapshot().replace("\n", "; ") + ".";
    }

    // ---- Sweep -------------------------------------------------------------

    /** Hourly: expire NEW requests past their life, then remove expired/dismissed rows,
     *  both in bounded batches so a backlog never loads everything at once. */
    @Scheduled(fixedDelayString = "${app.whatsapp-requests.sweep-ms:3600000}")
    @Transactional
    public void sweep() {
        LocalDateTime now = LocalDateTime.now();
        List<Long> toExpire;
        while (!(toExpire = requestRepository.findExpiredNewIds(now, PageRequest.of(0, SWEEP_BATCH))).isEmpty()) {
            requestRepository.markExpired(toExpire);
            if (toExpire.size() < SWEEP_BATCH) break;
        }
        List<Long> toDelete;
        while (!(toDelete = requestRepository.findSweepableIds(now, PageRequest.of(0, SWEEP_BATCH))).isEmpty()) {
            requestRepository.deleteByIdIn(toDelete);
            if (toDelete.size() < SWEEP_BATCH) break;
        }
    }

    // ---- Shared validation + pricing --------------------------------------

    private record Resolved(List<String> reasons, BigDecimal total, String snapshot) {}

    /**
     * Validate the cart the same way checkout does (store open, product in store and
     * active, modifiers valid, stock for ready items, fulfilment mode) and price it.
     * When {@code collect} is true every blocker is gathered as a reason; otherwise the
     * first blocker throws 400.
     */
    private Resolved resolve(Merchant merchant, String fulfilmentMethod, List<WhatsappRequestItem> items, boolean collect) {
        List<String> reasons = new ArrayList<>();
        OrderType type = typeOf(fulfilmentMethod);
        String mode = merchant.getFulfilmentMode();
        if (type == OrderType.DELIVERY && "PICKUP_ONLY".equals(mode)) fail(collect, reasons, "This store offers pickup only.");
        if (type == OrderType.PICKUP && "DELIVERY_ONLY".equals(mode)) fail(collect, reasons, "This store offers delivery only.");

        if (items == null || items.isEmpty()) {
            fail(collect, reasons, "Your cart is empty.");
            return new Resolved(reasons, BigDecimal.ZERO, "");
        }

        LocalDateTime now = LocalDateTime.now();
        BigDecimal total = BigDecimal.ZERO;
        List<String> lines = new ArrayList<>();
        for (WhatsappRequestItem item : items) {
            if (item.getProductId() == null || item.getQuantity() == null || item.getQuantity() <= 0) {
                fail(collect, reasons, "An item in your cart isn't valid.");
                continue;
            }
            Product product = productRepository.findByMerchantAndId(merchant, item.getProductId()).orElse(null);
            if (product == null || !Boolean.TRUE.equals(product.getIsActive())) {
                fail(collect, reasons, "An item in your cart is no longer available.");
                continue;
            }
            ModifierResolver.Resolution resolution;
            try {
                resolution = ModifierResolver.resolve(product, item.getModifierOptionIds());
            } catch (ResponseStatusException e) {
                fail(collect, reasons, product.getName() + ": " + e.getReason());
                continue;
            }
            if (!product.isPreOrder()) {
                int stock = product.getStock() == null ? 0 : product.getStock();
                if (stock <= 0) { fail(collect, reasons, "\"" + product.getName() + "\" is out of stock."); continue; }
                if (item.getQuantity() > stock) { fail(collect, reasons, "Only " + stock + " of \"" + product.getName() + "\" left."); continue; }
            }
            BigDecimal unit = product.effectivePriceAt(now).add(resolution.totalPerUnit());
            total = total.add(unit.multiply(BigDecimal.valueOf(item.getQuantity())));
            lines.add(item.getQuantity() + "x " + product.getName() + modifiersText(resolution));
        }
        return new Resolved(reasons, total, String.join("\n", lines));
    }

    private static String modifiersText(ModifierResolver.Resolution res) {
        if (res.selections() == null || res.selections().isEmpty()) return "";
        List<String> names = res.selections().stream().map(ModifierResolver.Selection::optionName).toList();
        return " (" + String.join(", ", names) + ")";
    }

    private void fail(boolean collect, List<String> reasons, String message) {
        if (collect) reasons.add(message);
        else throw new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    private WhatsappRequest requireNew(Merchant merchant, Long id) {
        WhatsappRequest wr = requestRepository.findByMerchantAndId(merchant, id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Request not found"));
        if (wr.getStatus() != WhatsappRequestStatus.NEW) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This request was already handled.");
        }
        return wr;
    }

    private static CheckoutMode checkoutModeOf(Merchant m) {
        return m.getCheckoutMode() == null ? CheckoutMode.APP_ONLY : m.getCheckoutMode();
    }

    private static OrderType typeOf(String fulfilmentMethod) {
        return "DELIVERY".equalsIgnoreCase(fulfilmentMethod) ? OrderType.DELIVERY : OrderType.PICKUP;
    }

    private static String combineNotes(String notes, String requestedTime) {
        String n = notes == null ? "" : notes.trim();
        String t = requestedTime == null ? "" : requestedTime.trim();
        if (!t.isEmpty()) n = n.isEmpty() ? "Requested time: " + t : n + "\nRequested time: " + t;
        return n.isEmpty() ? null : n;
    }

    private static boolean blank(String s) { return s == null || s.isBlank(); }
}
