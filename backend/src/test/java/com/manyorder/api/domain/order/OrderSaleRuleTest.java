package com.manyorder.api.domain.order;

import java.math.BigDecimal;
import java.util.concurrent.atomic.AtomicLong;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.transaction.annotation.Transactional;

import com.manyorder.api.domain.customer.Customer;
import com.manyorder.api.domain.customer.CustomerOrderStats;
import com.manyorder.api.domain.customer.CustomerRepository;
import com.manyorder.api.domain.merchant.Merchant;
import com.manyorder.api.domain.merchant.MerchantRepository;
import com.manyorder.api.domain.user.User;
import com.manyorder.api.domain.user.UserRepository;
import com.manyorder.api.domain.user.UserRole;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * The one sale rule, at the query level: a sale is a paid order that is not cancelled,
 * whatever its order status. Store revenue and a customer's total spent both follow it,
 * so unpaid, cancelled and refunded orders never add to either.
 */
@SpringBootTest
@Transactional
class OrderSaleRuleTest {

    @Autowired UserRepository userRepository;
    @Autowired MerchantRepository merchantRepository;
    @Autowired CustomerRepository customerRepository;
    @Autowired OrderRepository orderRepository;

    private static final AtomicLong UNIQ = new AtomicLong();

    @Test
    void revenueAndTotalSpentCountOnlyPaidNonCancelledOrders() {
        Merchant m = store();
        Customer c = customerRepository.save(new Customer(m, "Cust", "", "90000000"));

        order(m, c, OrderStatus.PENDING, PaymentStatus.PAID, "10.00");     // paid pending: a sale
        order(m, c, OrderStatus.COMPLETED, PaymentStatus.UNPAID, "20.00"); // finished but unpaid: not a sale
        order(m, c, OrderStatus.CANCELLED, PaymentStatus.PAID, "30.00");   // cancelled: not a sale
        order(m, c, OrderStatus.COMPLETED, PaymentStatus.REFUNDED, "40.00"); // refunded: not a sale
        order(m, c, OrderStatus.DELIVERED, PaymentStatus.PAID, "50.00");   // paid delivered: a sale
        order(m, c, OrderStatus.READY, PaymentStatus.UNPAID, "70.00");     // ready but unpaid: not a sale

        // Revenue = 10 + 50 = 60.
        assertEquals(0, new BigDecimal("60.00").compareTo(orderRepository.sumRevenue(m)));

        // Customer total spent follows the same rule (60); the order count and span still include
        // every non-cancelled order (5 of the 6, only the cancelled one dropped).
        CustomerOrderStats s = orderRepository.aggregateCustomerStats(m, OrderStatus.CANCELLED).stream()
                .filter(row -> row.getCustomerId().equals(c.getId()))
                .findFirst().orElseThrow();
        assertEquals(5, s.getOrderCount());
        assertEquals(0, new BigDecimal("60.00").compareTo(s.getTotalSpent()));
    }

    private Merchant store() {
        long n = UNIQ.incrementAndGet();
        User owner = new User("Owner " + n, "sale-" + n + "-" + System.nanoTime() + "@test.com", "x", UserRole.MERCHANT);
        owner = userRepository.save(owner);
        Merchant m = new Merchant(owner, "Store " + n, "sale-slug-" + n + "-" + System.nanoTime(), owner.getEmail(), "90000000");
        m.setCurrency("SGD");
        return merchantRepository.save(m);
    }

    private void order(Merchant m, Customer c, OrderStatus status, PaymentStatus payment, String total) {
        Order o = new Order(c, m);
        o.setStatus(status);
        o.setPaymentStatus(payment);
        o.setTotalAmount(new BigDecimal(total));
        orderRepository.save(o);
    }
}
