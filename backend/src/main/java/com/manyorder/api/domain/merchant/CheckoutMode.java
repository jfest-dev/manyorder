package com.manyorder.api.domain.merchant;

/**
 * How a store takes orders from its storefront.
 *
 * <ul>
 *   <li>{@code APP_ONLY} — the in-app checkout only (the default, and the behaviour
 *       before this setting existed).</li>
 *   <li>{@code WHATSAPP_ONLY} — only the "Order on WhatsApp" request flow.</li>
 *   <li>{@code BOTH} — the customer can choose either.</li>
 * </ul>
 *
 * The WhatsApp request flow is additionally gated by the server feature switch and by
 * the store having a WhatsApp number, so this setting alone never exposes it.
 */
public enum CheckoutMode {
    APP_ONLY,
    WHATSAPP_ONLY,
    BOTH;

    public boolean allowsApp() {
        return this == APP_ONLY || this == BOTH;
    }

    public boolean allowsWhatsapp() {
        return this == WHATSAPP_ONLY || this == BOTH;
    }
}
