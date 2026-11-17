package com.manyorder.api.domain.whatsapprequest;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.concurrent.atomic.AtomicLong;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.manyorder.api.domain.merchant.CheckoutMode;
import com.manyorder.api.domain.merchant.Merchant;
import com.manyorder.api.domain.merchant.MerchantRepository;
import com.manyorder.api.domain.order.CreateMerchantOrderRequest;
import com.manyorder.api.domain.order.OrderRepository;
import com.manyorder.api.domain.order.OrderResponse;
import com.manyorder.api.domain.order.OrderService;
import com.manyorder.api.domain.product.Product;
import com.manyorder.api.domain.product.ProductRepository;
import com.manyorder.api.domain.user.User;
import com.manyorder.api.domain.user.UserRepository;
import com.manyorder.api.domain.user.UserRole;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@Transactional
class WhatsappRequestServiceTest {

    @Autowired MerchantRepository merchantRepository;
    @Autowired ProductRepository productRepository;
    @Autowired WhatsappRequestRepository requestRepository;
    @Autowired OrderRepository orderRepository;
    @Autowired OrderService orderService;
    @Autowired UserRepository userRepository;

    private static final AtomicLong UNIQ = new AtomicLong();

    private WhatsappRequestService svc() {
        return new WhatsappRequestService(merchantRepository, productRepository, requestRepository,
                orderService);
    }

    // --- pre-check -----------------------------------------------------------

    @Test
    void precheck_ok_with_estimate_total() {
        Merchant m = store(CheckoutMode.BOTH, "6591234567");
        Product p = product(m, 10, true);
        WhatsappPrecheckResponse r = svc().precheck(precheckReq(m, "PICKUP", p.getId(), 2));
        assertThat(r.ok()).isTrue();
        assertThat(r.reasons()).isEmpty();
        assertThat(r.total()).isEqualByComparingTo("2.00"); // 2 x $1
        assertThat(r.currency()).isEqualTo("SGD");
    }

    @Test
    void precheck_collects_reasons_for_out_of_stock() {
        Merchant m = store(CheckoutMode.BOTH, "6591234567");
        Product p = product(m, 1, true);
        WhatsappPrecheckResponse r = svc().precheck(precheckReq(m, "PICKUP", p.getId(), 5));
        assertThat(r.ok()).isFalse();
        assertThat(r.reasons()).anyMatch(s -> s.contains("Only 1"));
    }

    // --- create / idempotency / gating --------------------------------------

    @Test
    void create_persists_a_request_and_no_order() {
        Merchant m = store(CheckoutMode.WHATSAPP_ONLY, "6591234567");
        Product p = product(m, 10, true);
        long ordersBefore = orderRepository.count();

        WhatsappRequestResponse res = svc().create(m.getSlug(), createReq("KB-1", m, p.getId(), 3));
        assertThat(res.status()).isEqualTo("NEW");
        assertThat(res.total()).isEqualByComparingTo("3.00");
        assertThat(res.items()).hasSize(1);
        assertThat(res.itemsSnapshot()).contains("3x");
        // A request never creates an order / touches stock.
        assertThat(orderRepository.count()).isEqualTo(ordersBefore);
        assertThat(productRepository.findById(p.getId()).orElseThrow().getStock()).isEqualTo(10);
    }

    @Test
    void create_sameRefSameRequest_isIdempotent() {
        Merchant m = store(CheckoutMode.BOTH, "6591234567");
        Product p = product(m, 10, true);
        WhatsappRequestService s = svc();
        // A retried save (same ref, same phone + items) returns the one stored row.
        WhatsappRequestResponse a = s.create(m.getSlug(), createReq("DUP-1", m, p.getId(), 1));
        WhatsappRequestResponse b = s.create(m.getSlug(), createReq("DUP-1", m, p.getId(), 1));
        assertThat(b.id()).isEqualTo(a.id());
        assertThat(requestRepository.count()).isEqualTo(1);
    }

    @Test
    void create_sameRefDifferentRequest_savesUnderNewCode_withoutLosing() {
        Merchant m = store(CheckoutMode.BOTH, "6591234567");
        Product p = product(m, 10, true);
        WhatsappRequestService s = svc();
        // Two different customers' requests collide on one ref code: neither is lost, and
        // the second is saved under a fresh code (not the colliding one).
        WhatsappRequestResponse a = s.create(m.getSlug(), createReq("DUP-2", m, p.getId(), 1));
        WhatsappRequestResponse b = s.create(m.getSlug(), createReq("DUP-2", m, p.getId(), 9));
        assertThat(b.id()).isNotEqualTo(a.id());
        assertThat(requestRepository.count()).isEqualTo(2);
        assertThat(a.refCode()).isEqualTo("DUP-2");
        assertThat(b.refCode()).isNotEqualTo("DUP-2");
        assertThat(b.refCode()).startsWith("DUP-2");
    }

    @Test
    void create_rejected_when_store_mode_is_app_only() {
        Merchant m = store(CheckoutMode.APP_ONLY, "6591234567");
        Product p = product(m, 10, true);
        assertThatThrownBy(() -> svc().create(m.getSlug(), createReq("X-2", m, p.getId(), 1)))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("isn't taking WhatsApp orders");
    }

    @Test
    void create_rejected_when_store_has_no_whatsapp_number() {
        Merchant m = store(CheckoutMode.WHATSAPP_ONLY, null);
        Product p = product(m, 10, true);
        assertThatThrownBy(() -> svc().create(m.getSlug(), createReq("X-3", m, p.getId(), 1)))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("no WhatsApp number");
    }

    // --- conversion ----------------------------------------------------------

    @Test
    void convert_creates_order_marks_converted_and_adds_provenance() {
        Merchant m = store(CheckoutMode.BOTH, "6591234567");
        Product p = product(m, 10, true);
        WhatsappRequestService s = svc();
        WhatsappRequestResponse req = s.create(m.getSlug(), createReq("CV-1", m, p.getId(), 2));

        OrderResponse order = s.convert(m, req.id(), manualOrder("Mei", p.getId()));
        assertThat(order.getId()).isNotNull();
        assertThat(order.getNotes()).contains("Created from request CV-1");

        WhatsappRequest after = requestRepository.findById(req.id()).orElseThrow();
        assertThat(after.getStatus()).isEqualTo(WhatsappRequestStatus.CONVERTED);
        assertThat(after.getConvertedOrderId()).isEqualTo(order.getId());

        // The ref is reachable from the created order, so the Orders screen can show and
        // search it: one-order lookup and the batch map both return "CV-1" for this order.
        assertThat(requestRepository.findByMerchantAndConvertedOrderId(m, order.getId()))
                .get().extracting(WhatsappRequest::getRefCode).isEqualTo("CV-1");
        assertThat(requestRepository.findRefCodesByConvertedOrderIds(m, List.of(order.getId())))
                .anySatisfy(row -> {
                    assertThat(row[0]).isEqualTo(order.getId());
                    assertThat(row[1]).isEqualTo("CV-1");
                });
    }

    @Test
    void attachRefs_fillsConvertedOrdersAndLeavesOthersNull() {
        Merchant m = store(CheckoutMode.BOTH, "6591234567");
        Product p = product(m, 10, true);
        WhatsappRequestService s = svc();
        WhatsappRequestResponse req = s.create(m.getSlug(), createReq("AT-1", m, p.getId(), 1));
        OrderResponse fromRequest = s.convert(m, req.id(), manualOrder("Mei", p.getId()));
        OrderResponse plain = orderService.createMerchantOrder(m, manualOrder("Sam", p.getId()));

        // Batch: the converted order gets its originating ref; a normal order stays null.
        java.util.List<OrderResponse> list = new java.util.ArrayList<>(java.util.List.of(fromRequest, plain));
        s.attachRefs(m, list);
        assertThat(fromRequest.getWhatsappRef()).isEqualTo("AT-1");
        assertThat(plain.getWhatsappRef()).isNull();

        // Single: the same for one order fetched fresh.
        OrderResponse one = orderService.toResponse(orderService.getOrder(m, fromRequest.getId()));
        s.attachRef(m, one);
        assertThat(one.getWhatsappRef()).isEqualTo("AT-1");
    }

    @Test
    void convert_fails_cleanly_and_keeps_request_when_stock_is_gone() {
        Merchant m = store(CheckoutMode.BOTH, "6591234567");
        Product p = product(m, 1, true);
        WhatsappRequestService s = svc();
        WhatsappRequestResponse req = s.create(m.getSlug(), createReq("CV-2", m, p.getId(), 1));
        // Stock runs out before the seller converts.
        p.setStock(0);
        productRepository.saveAndFlush(p);

        assertThatThrownBy(() -> s.convert(m, req.id(), manualOrder("Mei", p.getId())))
                .isInstanceOf(RuntimeException.class);
        // The request is untouched (still NEW) so the seller can retry.
        assertThat(requestRepository.findById(req.id()).orElseThrow().getStatus())
                .isEqualTo(WhatsappRequestStatus.NEW);
    }

    // --- sweep ---------------------------------------------------------------

    @Test
    void sweep_removes_expired_and_dismissed_but_keeps_live_requests() {
        Merchant m = store(CheckoutMode.BOTH, "6591234567");
        Product p = product(m, 10, true);
        WhatsappRequestService s = svc();

        WhatsappRequestResponse live = s.create(m.getSlug(), createReq("LIVE", m, p.getId(), 1));
        WhatsappRequestResponse old = s.create(m.getSlug(), createReq("OLD", m, p.getId(), 1));
        // Push the "old" one past its expiry.
        WhatsappRequest oldRow = requestRepository.findById(old.id()).orElseThrow();
        ReflectionTestUtils.setField(oldRow, "expiresAt", LocalDateTime.now().minusDays(1));
        requestRepository.saveAndFlush(oldRow);

        s.sweep();

        assertThat(requestRepository.findById(live.id())).isPresent();
        assertThat(requestRepository.findById(old.id())).isEmpty(); // expired then removed
    }

    // --- seeding helpers -----------------------------------------------------

    private User owner() {
        long n = UNIQ.incrementAndGet();
        User u = new User("Owner " + n, "wa-" + n + "-" + System.nanoTime() + "@test.com", "x", UserRole.MERCHANT);
        u.setVerified(true);
        return userRepository.save(u);
    }

    private Merchant store(CheckoutMode mode, String phone) {
        long n = UNIQ.incrementAndGet();
        Merchant m = new Merchant(owner(), "Store " + n, "wa-slug-" + n + "-" + System.nanoTime(),
                "s" + n + "@test.com", phone);
        m.setCurrency("SGD");
        m.setCheckoutMode(mode);
        return merchantRepository.save(m);
    }

    private Product product(Merchant m, int stock, boolean active) {
        Product p = new Product(m, "Prod " + UNIQ.incrementAndGet(), "d", new BigDecimal("1.00"));
        p.setStock(stock);
        p.setIsActive(active);
        p.setPreOrder(false);
        return productRepository.save(p);
    }

    private WhatsappPrecheckRequest precheckReq(Merchant m, String fulfil, Long productId, int qty) {
        WhatsappPrecheckRequest r = new WhatsappPrecheckRequest();
        r.setMerchantId(m.getId());
        r.setFulfilmentMethod(fulfil);
        r.setItems(List.of(item(productId, qty)));
        return r;
    }

    private CreateWhatsappRequestRequest createReq(String ref, Merchant m, Long productId, int qty) {
        CreateWhatsappRequestRequest r = new CreateWhatsappRequestRequest();
        r.setRefCode(ref);
        r.setCustomerName("Mei");
        r.setCustomerPhone("91234567");
        r.setFulfilmentMethod("PICKUP");
        r.setItems(List.of(item(productId, qty)));
        return r;
    }

    private WhatsappRequestItem item(Long productId, int qty) {
        WhatsappRequestItem i = new WhatsappRequestItem();
        i.setProductId(productId);
        i.setQuantity(qty);
        return i;
    }

    private CreateMerchantOrderRequest manualOrder(String name, Long productId) {
        CreateMerchantOrderRequest o = new CreateMerchantOrderRequest();
        o.setCustomerName(name);
        o.setPhoneNumber("91234567");
        CreateMerchantOrderRequest.ItemRequest it = new CreateMerchantOrderRequest.ItemRequest();
        ReflectionTestUtils.setField(it, "productId", productId);
        ReflectionTestUtils.setField(it, "quantity", 1);
        o.setItems(List.of(it));
        return o;
    }
}
