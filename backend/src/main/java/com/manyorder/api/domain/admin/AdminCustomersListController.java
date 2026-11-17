package com.manyorder.api.domain.admin;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * The admin customers list: shops with their customer counts, paged in the database and
 * searchable by shop name. Shop-level only — it never exposes an individual customer's
 * name, phone or email. PLATFORM_ADMIN-only via SecurityConfig.
 */
@RestController
@RequestMapping("/admin/customers")
public class AdminCustomersListController {

    private final AdminMerchantService adminMerchantService;

    public AdminCustomersListController(AdminMerchantService adminMerchantService) {
        this.adminMerchantService = adminMerchantService;
    }

    @GetMapping("/search")
    public AdminCustomersPage search(
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "25") int size) {
        return adminMerchantService.searchCustomers(q, page, size);
    }
}
