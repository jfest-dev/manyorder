package com.manyorder.api.domain.admin;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * The admin owners list: merchant accounts with how many live shops each runs and when they
 * signed up, paged in the database and searchable by name or email. Account-level only: it
 * never exposes a phone number. PLATFORM_ADMIN-only via SecurityConfig.
 */
@RestController
@RequestMapping("/admin/owners")
public class AdminOwnersListController {

    private final AdminMerchantService adminMerchantService;

    public AdminOwnersListController(AdminMerchantService adminMerchantService) {
        this.adminMerchantService = adminMerchantService;
    }

    @GetMapping("/search")
    public AdminOwnersPage search(
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "25") int size) {
        return adminMerchantService.searchOwners(q, page, size);
    }
}
