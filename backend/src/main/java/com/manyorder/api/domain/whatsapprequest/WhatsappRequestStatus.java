package com.manyorder.api.domain.whatsapprequest;

/**
 * Lifecycle of a WhatsApp order request. A request is a lead the customer sent over
 * WhatsApp, never an order: it starts NEW, and the seller either turns it into a real
 * order (CONVERTED) or sets it aside (DISMISSED). Untouched requests EXPIRE and are
 * swept. These values live only on the whatsapp_requests table; no order enum changes.
 */
public enum WhatsappRequestStatus {
    NEW,
    CONVERTED,
    DISMISSED,
    EXPIRED,
}
