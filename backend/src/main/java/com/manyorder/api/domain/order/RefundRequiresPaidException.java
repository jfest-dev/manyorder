package com.manyorder.api.domain.order;

import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import com.manyorder.api.common.ErrorCoded;

/**
 * A request tried to mark an order Refunded that was not Paid. A refund only makes
 * sense on money that was taken, so the server rejects it with a 400 and the stable
 * code {@code REFUND_REQUIRES_PAID}, which the client maps to a clear message.
 */
public class RefundRequiresPaidException extends ResponseStatusException implements ErrorCoded {

    public static final String CODE = "REFUND_REQUIRES_PAID";

    public RefundRequiresPaidException() {
        super(HttpStatus.BAD_REQUEST, "An order can only be refunded after it is marked paid.");
    }

    @Override
    public String errorCode() {
        return CODE;
    }
}
