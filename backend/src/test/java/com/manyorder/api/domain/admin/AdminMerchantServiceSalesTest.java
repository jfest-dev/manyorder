package com.manyorder.api.domain.admin;

import java.math.BigDecimal;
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
import com.manyorder.api.domain.order.Order;
import com.manyorder.api.domain.order.OrderRepository;
import com.manyorder.api.domain.order.OrderStatus;
import com.manyorder.api.domain.order.OrderType;
import com.manyorder.api.domain.order.PaymentStatus;
import com.manyorder.api.domain.user.User;
import com.manyorder.api.domain.user.UserRepository;
import com.manyorder.api.domain.user.UserRole;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The admin Merchants "Top sales" sort: ranks by recorded revenue (completed and delivered)
 *  within one currency, and the summary carries that revenue, from one grouped query. */
@SpringBootTest
@Transactional
class AdminMerchantServiceSalesTest {

    @Autowired AdminMerchantService service;
    @Autowired UserRepository userRepository;
    @Autowired MerchantRepository merchantRepository;
    @Autowired OrderRepository orderRepository;

    private static final AtomicLong UNIQ = new AtomicLong();

    @Test
    void topSalesRanksByRecordedRevenueWithinOneCurrency() {
        String tag = "sales-" + System.nanoTime();
        // Three SGD shops: B has the most recorded revenue, A less, C none (its order is pending).
        Merchant a = store(tag + " A", "SGD");
        order(a, OrderStatus.DELIVERED, PaymentStatus.PAID, "100.00");
        Merchant b = store(tag + " B", "SGD");
        order(b, OrderStatus.DELIVERED, PaymentStatus.PAID, "200.00");
        order(b, OrderStatus.COMPLETED, PaymentStatus.PAID, "100.00"); // 300 total
        Merchant c = store(tag + " C", "SGD");
        order(c, OrderStatus.PENDING, PaymentStatus.UNPAID, "999.00"); // unpaid, so not a sale

        var page = service.searchMerchants(tag, null, "SGD", null, "sales", 1, 20);
        List<AdminMerchantSummary> rows = page.content();
        assertEquals(3, rows.size());
        // Highest revenue first: B (300), A (100), C (0).
        assertEquals(b.getId(), rows.get(0).id());
        assertEquals(a.getId(), rows.get(1).id());
        assertEquals(c.getId(), rows.get(2).id());
        // The summary carries the recorded revenue, pending excluded.
        assertTrue(new BigDecimal("300.00").compareTo(rows.get(0).sales()) == 0);
        assertTrue(new BigDecimal("100.00").compareTo(rows.get(1).sales()) == 0);
        assertTrue(BigDecimal.ZERO.compareTo(rows.get(2).sales()) == 0);
    }

    // --- seeding helpers ---

    private Merchant store(String name, String currency) {
        long n = UNIQ.incrementAndGet();
        User owner = new User("Owner " + n, "ms-" + n + "-" + System.nanoTime() + "@test.com", "x", UserRole.MERCHANT);
        ReflectionTestUtils.setField(owner, "createdAt", LocalDateTime.of(2026, 1, 1, 0, 0));
        owner = userRepository.save(owner);
        Merchant m = new Merchant(owner, name, "ms-slug-" + n + "-" + System.nanoTime(), owner.getEmail(), "90000000");
        m.setCurrency(currency);
        ReflectionTestUtils.setField(m, "createdAt", LocalDateTime.of(2026, 1, 1, 0, 0));
        return merchantRepository.save(m);
    }

    private void order(Merchant m, OrderStatus status, PaymentStatus payment, String total) {
        Order o = new Order(m, OrderType.PICKUP, "Cust", "90000000");
        o.setStatus(status);
        o.setPaymentStatus(payment);
        o.setTotalAmount(new BigDecimal(total));
        orderRepository.save(o);
    }
}
