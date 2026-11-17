package com.manyorder.api.domain.admin;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.manyorder.api.domain.order.OrderResponse;
import com.manyorder.api.domain.order.OrderService;
import com.manyorder.api.domain.order.OrderStatus;

@RestController
@RequestMapping("/admin/orders")
public class AdminOrderController {

    private final OrderService orderService;
    private final AdminMerchantService adminMerchantService;

    public AdminOrderController(OrderService orderService, AdminMerchantService adminMerchantService) {
        this.orderService = orderService;
        this.adminMerchantService = adminMerchantService;
    }

    /**
     * Server-side paged orders across every store for the admin orders list: newest
     * first, 25 per page by default, filtered by the shared date range, a search term
     * (store name or order number) and an order status. Only one page is loaded at a time.
     */
    @GetMapping("/search")
    public AdminOrdersPage search(
            @RequestParam(required = false) String range,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(required = false) String q,
            @RequestParam(required = false) String status,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "25") int size) {
        return adminMerchantService.searchOrders(range, from, to, q, status, page, size);
    }

   @GetMapping
    public List<OrderResponse> getAllOrders() {
    return orderService.getAllOrders()
            .stream()
            .map(orderService::toResponse)
            .toList();
    }

    @GetMapping("/merchant")
    public List<OrderResponse> getOrdersByMerchant(@RequestParam Long merchantId) {
        return orderService.getOrdersForAdminByMerchantId(merchantId)
            .stream()
            .map(orderService::toResponse)
            .toList();
    }

    @GetMapping("/customer")
    public List<OrderResponse> getOrdersByCustomer(@RequestParam Long customerId) {
        return orderService.getOrdersForAdminByCustomerId(customerId)
            .stream()
            .map(orderService::toResponse)
            .toList();
    }

    @GetMapping("/status")
    public List<OrderResponse> getOrdersByStatus(@RequestParam OrderStatus status) {
        return orderService.getOrdersForAdminByStatus(status)
            .stream()
            .map(orderService::toResponse)
            .toList();
    }

    @GetMapping("/date-range")
    public List<OrderResponse> getOrdersByDateRange(
        @RequestParam String start,
        @RequestParam String end
    )  {
        return orderService.getOrdersForAdminByDateRange(
            LocalDateTime.parse(start),
            LocalDateTime.parse(end)
    )
    .stream()
    .map(orderService::toResponse)
    .toList();
    }
}