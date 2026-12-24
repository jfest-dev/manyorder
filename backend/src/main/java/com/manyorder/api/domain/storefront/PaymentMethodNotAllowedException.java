package com.manyorder.api.domain.storefront;

import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import com.manyorder.api.common.ErrorCoded;

/**
 * A checkout sent a payment method the store does not offer for the order's
 * fulfilment type (the merchant turned it off, or a stale/tampered storefront
 * sent it). A 400 with the stable code {@code PAYMENT_METHOD_NOT_ALLOWED} so the
 * client can map it to a reload of the options.
 */
public class PaymentMethodNotAllowedException extends ResponseStatusException implements ErrorCoded {

    public static final String CODE = "PAYMENT_METHOD_NOT_ALLOWED";

    public PaymentMethodNotAllowedException() {
        super(HttpStatus.BAD_REQUEST, "That payment option is not available for this order. Please pick another.");
    }

    @Override
    public String errorCode() {
        return CODE;
    }
}
