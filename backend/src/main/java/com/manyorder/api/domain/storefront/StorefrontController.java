package com.manyorder.api.domain.storefront;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import com.manyorder.api.config.RateLimitFilter;
import com.manyorder.api.domain.discount.DiscountService;
import com.manyorder.api.domain.discount.PublicOfferResponse;
import com.manyorder.api.domain.merchant.Merchant;
import com.manyorder.api.domain.merchant.MerchantRepository;
import com.manyorder.api.domain.order.OrderItemRepository;
import com.manyorder.api.domain.order.OrderSource;
import com.manyorder.api.domain.order.OrderStatus;
import com.manyorder.api.domain.product.ProductResponse;
import com.manyorder.api.domain.product.ProductService;
import com.manyorder.api.domain.realtime.StoreStreamService;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

@RestController
@RequestMapping("/public")
public class StorefrontController {

    /** An item counts as "sold" once its order is completed or delivered (matches ProductService). */
    private static final List<OrderStatus> SOLD_STATUSES =
            List.of(OrderStatus.COMPLETED, OrderStatus.DELIVERED);

    private final ProductService productService;
    private final MerchantRepository merchantRepository;
    private final OrderItemRepository orderItemRepository;
    private final DiscountService discountService;
    private final StoreStreamService storeStreamService;

    public StorefrontController(ProductService productService,
                                MerchantRepository merchantRepository,
                                OrderItemRepository orderItemRepository,
                                DiscountService discountService,
                                StoreStreamService storeStreamService) {
        this.productService = productService;
        this.merchantRepository = merchantRepository;
        this.orderItemRepository = orderItemRepository;
        this.discountService = discountService;
        this.storeStreamService = storeStreamService;
    }

    /** Public store lookup by slug: powers the storefront and Sign In to Store branding. */
    @GetMapping("/stores/{slug}")
    public PublicStoreResponse getStoreBySlug(@PathVariable String slug) {
        Merchant merchant = merchantRepository.findBySlugAndArchivedAtIsNullAndSuspendedAtIsNull(slug.toLowerCase())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Store not found"));
        // Public "sold" tally counts STOREFRONT orders only (manual dashboard
        // orders don't inflate the number a customer sees).
        long totalItemsSold = orderItemRepository.sumAllSoldByMerchantAndSource(
                merchant, SOLD_STATUSES, OrderSource.STOREFRONT);
        return new PublicStoreResponse(merchant, totalItemsSold);
    }

    /**
     * Live store-changed stream (Server Sent Events) for an open shop page. No auth
     * and no body: a public GET the storefront opens with a fetch based stream. An
     * unknown slug, and a store that is archived (merchant-closed) or suspended
     * (admin-blocked), return 404, the same as the store load, so a closed store
     * opens no stream. The client is counted by its real IP (resolved the same way as
     * the rate limiter), and a cap refusal maps to 429 (per IP) or 503 (global).
     * Pushes a tiny data-less signal; the shop page then reloads what it needs.
     */
    @GetMapping("/stores/{slug}/stream")
    public SseEmitter streamStoreChanges(@PathVariable String slug,
                                         HttpServletRequest request,
                                         HttpServletResponse response) {
        Merchant merchant = merchantRepository.findBySlugAndArchivedAtIsNullAndSuspendedAtIsNull(slug.toLowerCase())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Store not found"));
        // Keep proxies from buffering or caching the stream; no compression here.
        response.setHeader("Cache-Control", "no-cache");
        response.setHeader("X-Accel-Buffering", "no");
        response.setHeader("Connection", "keep-alive");
        try {
            return storeStreamService.open(merchant.getId(), RateLimitFilter.clientKey(request));
        } catch (StoreStreamService.StreamLimitExceededException ex) {
            HttpStatus status = ex.isGlobal() ? HttpStatus.SERVICE_UNAVAILABLE : HttpStatus.TOO_MANY_REQUESTS;
            throw new ResponseStatusException(status, "Too many live connections, please retry shortly.");
        }
    }

    @GetMapping("/storefront/{merchantId}/products")
    public List<ProductResponse> getActiveProducts(@PathVariable Long merchantId) {
        return productService.getActiveProductsByMerchantId(merchantId);
    }

    /** Public, one-tap-applicable offers for a store. Only discounts the merchant
     *  marked public and that are currently live; private codes never appear. */
    @GetMapping("/storefront/{merchantId}/offers")
    public List<PublicOfferResponse> getPublicOffers(@PathVariable Long merchantId) {
        Merchant merchant = merchantRepository.findById(merchantId)
                .filter(m -> !m.isArchived() && !m.isSuspended())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Store not found"));
        return discountService.listPublicOffers(merchant);
    }
}
