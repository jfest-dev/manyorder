package com.manyorder.api.domain.realtime;

/**
 * Published after a merchant save that changes something a storefront shows (store
 * settings, products, discounts, categories) has been committed, so open shop pages
 * for that store can refresh. Deliberately tiny: a store id only, no detail of what
 * changed. The shop page reloads what it needs through the normal public endpoints
 * once it has the signal.
 */
public record StoreChangedEvent(Long storeId) {}
