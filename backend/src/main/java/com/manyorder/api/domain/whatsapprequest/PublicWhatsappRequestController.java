package com.manyorder.api.domain.whatsapprequest;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import jakarta.validation.Valid;

/**
 * Public (no-auth) surface for the WhatsApp request flow:
 *   POST /public/whatsapp-requests/precheck     read-only availability + estimate
 *   POST /public/stores/{slug}/whatsapp-requests the background save after the tap
 * Both are rate-limited (precheck as a READ, the save as STRICT) in RateLimitFilter.
 */
@RestController
@RequestMapping("/public")
public class PublicWhatsappRequestController {

    private final WhatsappRequestService service;

    public PublicWhatsappRequestController(WhatsappRequestService service) {
        this.service = service;
    }

    @PostMapping("/whatsapp-requests/precheck")
    public WhatsappPrecheckResponse precheck(@Valid @RequestBody WhatsappPrecheckRequest request) {
        return service.precheck(request);
    }

    @PostMapping("/stores/{slug}/whatsapp-requests")
    @ResponseStatus(HttpStatus.CREATED)
    public WhatsappRequestResponse create(@PathVariable String slug,
                                          @Valid @RequestBody CreateWhatsappRequestRequest request) {
        return service.create(slug, request);
    }
}
