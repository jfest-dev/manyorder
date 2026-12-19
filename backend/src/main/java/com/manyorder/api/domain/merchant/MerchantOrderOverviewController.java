package com.manyorder.api.domain.merchant;

import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import com.manyorder.api.domain.order.OrderService;
import com.manyorder.api.domain.order.StoreUnseenCountResponse;
import com.manyorder.api.domain.realtime.OrderStreamService;
import com.manyorder.api.domain.user.User;
import com.manyorder.api.domain.user.UserRole;
import com.manyorder.api.domain.whatsapprequest.WhatsappRequestService;
import com.manyorder.api.security.CurrentUserService;

import jakarta.servlet.http.HttpServletResponse;

/**
 * Cross-store order overview for the signed-in user, powering the sidebar's
 * new-order badges in one call: a count per store the user can access (an owner's
 * non-archived stores, or a staff member's single assigned store).
 */
@RestController
@RequestMapping("/merchant/orders")
public class MerchantOrderOverviewController {

    private final OrderService orderService;
    private final CurrentUserService currentUserService;
    private final MerchantRepository merchantRepository;
    private final WhatsappRequestService whatsappRequestService;
    private final OrderStreamService orderStreamService;

    public MerchantOrderOverviewController(OrderService orderService,
                                           CurrentUserService currentUserService,
                                           MerchantRepository merchantRepository,
                                           WhatsappRequestService whatsappRequestService,
                                           OrderStreamService orderStreamService) {
        this.orderService = orderService;
        this.currentUserService = currentUserService;
        this.merchantRepository = merchantRepository;
        this.whatsappRequestService = whatsappRequestService;
        this.orderStreamService = orderStreamService;
    }

    /**
     * Live new-order stream (Server Sent Events) for the signed-in user, scoped
     * server side to the stores they may see (an owner's stores, a staff member's
     * one store). No store id and no token in the URL: the caller authenticates
     * with the usual Authorization header via a fetch based stream, and the stores
     * are derived from the principal. Pushes a tiny new-order event; the screen then
     * loads what it needs.
     */
    @GetMapping("/stream")
    public SseEmitter stream(Authentication authentication, HttpServletResponse response) {
        User user = currentUserService.require(authentication);
        Set<Long> storeIds = accessibleStores(user).stream().map(Merchant::getId).collect(Collectors.toSet());
        // Keep proxies from buffering or caching the stream; no compression here.
        response.setHeader("Cache-Control", "no-cache");
        response.setHeader("X-Accel-Buffering", "no");
        response.setHeader("Connection", "keep-alive");
        return orderStreamService.open(user.getId(), storeIds);
    }

    /** The "needs attention" count per accessible store: storefront orders still waiting
     *  for the merchant to act (PENDING) plus new WhatsApp requests. The order part is not
     *  tied to the "seen" timestamp, so it drops only when the merchant moves an order out
     *  of PENDING; the WhatsApp part is still measured since Orders was last opened and
     *  clears on mark-seen. The path and the response shape are unchanged. */
    @GetMapping("/unseen-counts")
    public List<StoreUnseenCountResponse> unseenCounts(Authentication authentication) {
        User user = currentUserService.require(authentication);
        return accessibleStores(user).stream()
                .map(store -> new StoreUnseenCountResponse(store.getId(),
                        orderService.pendingOrderCount(store) + whatsappRequestService.unseenRequestCount(store)))
                .toList();
    }

    /** The stores this user may see orders for: a staff member's one store, else
     *  the owner's non-archived stores. */
    private List<Merchant> accessibleStores(User user) {
        if (user.getRole() == UserRole.STAFF) {
            Merchant store = user.getStaffStore();
            return store == null ? List.of() : List.of(store);
        }
        return merchantRepository.findByOwnerAndArchivedAtIsNullOrderByCreatedAtAsc(user);
    }
}
