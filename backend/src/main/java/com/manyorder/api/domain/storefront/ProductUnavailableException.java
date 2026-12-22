package com.manyorder.api.domain.storefront;

import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import com.manyorder.api.common.ErrorCoded;

/**
 * A checkout line references a product that is no longer available (the merchant
 * deactivated it after the shop page loaded). A 409 conflict rather than a 400, so
 * the client can tell "the catalogue changed under you, refresh" apart from a
 * malformed request, carrying the stable code {@code PRODUCT_UNAVAILABLE} and a
 * message that names the product.
 */
public class ProductUnavailableException extends ResponseStatusException implements ErrorCoded {

    public static final String CODE = "PRODUCT_UNAVAILABLE";

    public ProductUnavailableException(String productName) {
        super(HttpStatus.CONFLICT, productName + " is no longer available. Please refresh the shop.");
    }

    @Override
    public String errorCode() {
        return CODE;
    }
}
