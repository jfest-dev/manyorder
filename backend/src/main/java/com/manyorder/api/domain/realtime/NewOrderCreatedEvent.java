package com.manyorder.api.domain.realtime;

/**
 * Published after a new order is persisted, so live merchant screens can be told
 * one arrived. Deliberately tiny: a store id and the order id/number, no customer
 * data and no order detail. The screen loads what it needs through the normal
 * authenticated endpoints once it has the signal.
 */
public record NewOrderCreatedEvent(Long storeId, Long orderId, Long orderNumber) {}
