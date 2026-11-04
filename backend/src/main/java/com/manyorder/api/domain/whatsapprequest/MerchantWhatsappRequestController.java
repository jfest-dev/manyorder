package com.manyorder.api.domain.whatsapprequest;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.manyorder.api.domain.merchant.Merchant;
import com.manyorder.api.domain.order.CreateMerchantOrderRequest;
import com.manyorder.api.domain.order.OrderResponse;
import com.manyorder.api.domain.user.User;
import com.manyorder.api.security.CurrentUserService;
import com.manyorder.api.security.StoreAccessService;

import jakarta.validation.Valid;

/**
 * Seller inbox for WhatsApp requests. Store identity comes from the path and is checked
 * against the JWT user. Reading and dismissing need store membership; converting a
 * request into an order needs ownership (same as creating a manual order).
 */
@RestController
@RequestMapping("/merchant/stores/{storeId}/whatsapp-requests")
public class MerchantWhatsappRequestController {

    private final WhatsappRequestService service;
    private final CurrentUserService currentUserService;
    private final StoreAccessService storeAccessService;

    public MerchantWhatsappRequestController(WhatsappRequestService service,
                                             CurrentUserService currentUserService,
                                             StoreAccessService storeAccessService) {
        this.service = service;
        this.currentUserService = currentUserService;
        this.storeAccessService = storeAccessService;
    }

    /** The open inbox: NEW requests, newest first. */
    @GetMapping
    public List<WhatsappRequestResponse> list(@PathVariable Long storeId, Authentication authentication) {
        User user = currentUserService.require(authentication);
        Merchant merchant = storeAccessService.requireStoreMembership(user, storeId);
        return service.list(merchant, WhatsappRequestStatus.NEW);
    }

    /** Count of NEW requests, for the sidebar/Orders badge. */
    @GetMapping("/count")
    public CountResponse count(@PathVariable Long storeId, Authentication authentication) {
        User user = currentUserService.require(authentication);
        Merchant merchant = storeAccessService.requireStoreMembership(user, storeId);
        return new CountResponse(service.countNew(merchant));
    }

    /** Make order: creates a normal order via the manual-order path, then marks the
     *  request CONVERTED. Owner only (it creates an order). */
    @PostMapping("/{id}/convert")
    @ResponseStatus(HttpStatus.CREATED)
    public OrderResponse convert(@PathVariable Long storeId,
                                 @PathVariable Long id,
                                 @Valid @RequestBody CreateMerchantOrderRequest body,
                                 Authentication authentication) {
        User user = currentUserService.require(authentication);
        Merchant merchant = storeAccessService.requireOwnedStore(user, storeId);
        return service.convert(merchant, id, body);
    }

    @PostMapping("/{id}/dismiss")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void dismiss(@PathVariable Long storeId, @PathVariable Long id, Authentication authentication) {
        User user = currentUserService.require(authentication);
        Merchant merchant = storeAccessService.requireStoreMembership(user, storeId);
        service.dismiss(merchant, id);
    }

    public record CountResponse(long count) {}
}
