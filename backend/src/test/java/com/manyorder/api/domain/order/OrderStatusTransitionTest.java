package com.manyorder.api.domain.order;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * The status state machine per fulfilment type. A delivery order keeps the full
 * lifecycle including OUT_FOR_DELIVERY and DELIVERED; a pickup order has no delivery
 * stage, so it is never moved into those, yet a pickup order already stuck in one of
 * them (from older data) can still reach COMPLETED or be cancelled. isValidStatusTransition
 * is pure, so it needs no wiring.
 */
class OrderStatusTransitionTest {

    private final OrderService service = new OrderService(null, null, null, null, null, null);

    private boolean ok(OrderType type, OrderStatus from, OrderStatus to) {
        return service.isValidStatusTransition(type, from, to);
    }

    @Test
    void sharedEarlyChain_isTheSameForBothTypes() {
        for (OrderType type : OrderType.values()) {
            assertTrue(ok(type, OrderStatus.PENDING, OrderStatus.CONFIRMED));
            assertTrue(ok(type, OrderStatus.CONFIRMED, OrderStatus.PREPARING));
            assertTrue(ok(type, OrderStatus.PREPARING, OrderStatus.READY));
            assertTrue(ok(type, OrderStatus.READY, OrderStatus.COMPLETED));
            // Cancel is reachable from every active state for both types.
            assertTrue(ok(type, OrderStatus.PENDING, OrderStatus.CANCELLED));
            assertTrue(ok(type, OrderStatus.READY, OrderStatus.CANCELLED));
            // A completed order is final for both types.
            assertFalse(ok(type, OrderStatus.COMPLETED, OrderStatus.CANCELLED));
            assertFalse(ok(type, OrderStatus.COMPLETED, OrderStatus.READY));
        }
    }

    @Test
    void deliveryOrder_keepsTheDeliveryStages() {
        assertTrue(ok(OrderType.DELIVERY, OrderStatus.READY, OrderStatus.OUT_FOR_DELIVERY));
        assertTrue(ok(OrderType.DELIVERY, OrderStatus.OUT_FOR_DELIVERY, OrderStatus.DELIVERED));
        assertTrue(ok(OrderType.DELIVERY, OrderStatus.DELIVERED, OrderStatus.COMPLETED));
    }

    @Test
    void pickupOrder_neverEntersADeliveryStage() {
        // Not offered or accepted as a target, at any point in the chain.
        assertFalse(ok(OrderType.PICKUP, OrderStatus.READY, OrderStatus.OUT_FOR_DELIVERY));
        assertFalse(ok(OrderType.PICKUP, OrderStatus.READY, OrderStatus.DELIVERED));
        assertFalse(ok(OrderType.PICKUP, OrderStatus.PREPARING, OrderStatus.OUT_FOR_DELIVERY));
        assertFalse(ok(OrderType.PICKUP, OrderStatus.CONFIRMED, OrderStatus.DELIVERED));
        // Its real path at READY is straight to COMPLETED.
        assertTrue(ok(OrderType.PICKUP, OrderStatus.READY, OrderStatus.COMPLETED));
    }

    @Test
    void stuckPickupOrder_canStillBeCompletedOrCancelled() {
        // Older pickup orders may already sit in a delivery stage; never strand them.
        assertTrue(ok(OrderType.PICKUP, OrderStatus.OUT_FOR_DELIVERY, OrderStatus.COMPLETED));
        assertTrue(ok(OrderType.PICKUP, OrderStatus.OUT_FOR_DELIVERY, OrderStatus.CANCELLED));
        assertTrue(ok(OrderType.PICKUP, OrderStatus.DELIVERED, OrderStatus.COMPLETED));
        assertTrue(ok(OrderType.PICKUP, OrderStatus.DELIVERED, OrderStatus.CANCELLED));
    }
}
