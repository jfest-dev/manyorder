package com.manyorder.api;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MvcResult;

import com.manyorder.api.domain.realtime.OrderStreamService;

import static org.hamcrest.Matchers.greaterThanOrEqualTo;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.after;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The new-order event is published from both order creation paths, delivered only
 * after the transaction commits, and isolated so a delivery problem can never slow
 * or fail placing an order. The stream endpoint is authenticated. Store scoped fan
 * out and the connection cap are covered by OrderStreamServiceTest.
 */
class NewOrderStreamIntegrationTest extends IntegrationTestBase {

    @MockitoSpyBean private OrderStreamService orderStreamService;

    private long createProduct(String token, long storeId, Map<String, Object> body) throws Exception {
        MvcResult r = mockMvc.perform(post("/merchant/stores/" + storeId + "/products")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isCreated()).andReturn();
        return json(r).get("id").asLong();
    }

    private void guestCheckout(long storeId, List<Map<String, Object>> items, int expected) throws Exception {
        mockMvc.perform(post("/public/checkout")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "merchantId", storeId,
                                "customerName", "Guest",
                                "customerPhone", "+6588881234",
                                "fulfilmentMethod", "PICKUP",
                                "items", items))))
                .andExpect(status().is(expected));
    }

    @Test
    void guestCheckout_publishesOneEventForTheStore() throws Exception {
        String token = registerAndGetToken("stream-guest@test.com", "MERCHANT", null);
        long storeId = createStore(token, "Stream Store", "stream-store");
        long productId = createProduct(token, storeId, Map.of("name", "Latte", "price", 5.0, "stock", 100));

        guestCheckout(storeId, List.of(Map.of("productId", productId, "quantity", 1)), 201);

        // Delivered after commit, off the request thread: wait briefly for it.
        verify(orderStreamService, timeout(3000).times(1)).publishNewOrder(eq(storeId), anyLong(), anyLong());
    }

    @Test
    void splitCheckout_publishesOneEventPerOrder() throws Exception {
        String token = registerAndGetToken("stream-split@test.com", "MERCHANT", null);
        long storeId = createStore(token, "Split Stream", "split-stream-store");
        long ready = createProduct(token, storeId, Map.of("name", "Ready Bun", "price", 4.0, "stock", 100));
        long preorder = createProduct(token, storeId, Map.of(
                "name", "Pre Cake", "price", 20.0, "stock", 100,
                "preOrder", true, "preOrderReadyDate", "2099-01-01"));

        guestCheckout(storeId, List.of(
                Map.of("productId", ready, "quantity", 1),
                Map.of("productId", preorder, "quantity", 1)), 201);

        // One ready order and one pre-order order: two events for this store.
        verify(orderStreamService, timeout(3000).times(2)).publishNewOrder(eq(storeId), anyLong(), anyLong());
    }

    @Test
    void manualMerchantOrder_publishesAnEvent() throws Exception {
        String token = registerAndGetToken("stream-manual@test.com", "MERCHANT", null);
        long storeId = createStore(token, "Manual Stream", "manual-stream-store");
        long productId = createProduct(token, storeId, Map.of("name", "Tea", "price", 3.0, "stock", 100));

        mockMvc.perform(post("/merchant/stores/" + storeId + "/orders")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "customerName", "Walk In",
                                "orderType", "PICKUP",
                                "items", List.of(Map.of("productId", productId, "quantity", 2))))))
                .andExpect(status().isCreated());

        verify(orderStreamService, timeout(3000).times(1)).publishNewOrder(eq(storeId), anyLong(), anyLong());
    }

    @Test
    void rolledBackCheckout_publishesNothing() throws Exception {
        String token = registerAndGetToken("stream-rollback@test.com", "MERCHANT", null);
        long storeId = createStore(token, "Rollback Stream", "rollback-stream-store");
        // Stock of 1, order 5: the stock draw-down rejects and rolls back the checkout.
        long productId = createProduct(token, storeId, Map.of("name", "Scarce", "price", 2.0, "stock", 1));

        guestCheckout(storeId, List.of(Map.of("productId", productId, "quantity", 5)), 400);

        // AFTER_COMMIT never runs for a rolled-back transaction, so no event fires.
        verify(orderStreamService, after(1000).never()).publishNewOrder(eq(storeId), anyLong(), anyLong());
    }

    @Test
    void aPushFailureNeverFailsTheOrder() throws Exception {
        String token = registerAndGetToken("stream-fail@test.com", "MERCHANT", null);
        long storeId = createStore(token, "Fail Stream", "fail-stream-store");
        long productId = createProduct(token, storeId, Map.of("name", "Flat White", "price", 6.0, "stock", 100));

        doThrow(new RuntimeException("boom")).when(orderStreamService).publishNewOrder(anyLong(), anyLong(), anyLong());

        // The checkout still succeeds even though the push throws.
        guestCheckout(storeId, List.of(Map.of("productId", productId, "quantity", 1)), 201);

        // And the order really was persisted.
        mockMvc.perform(get("/merchant/stores/" + storeId + "/orders")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()", greaterThanOrEqualTo(1)));
    }

    @Test
    void streamEndpoint_opensForAnAuthedMerchant_andRejectsWithoutAToken() throws Exception {
        String token = registerAndGetToken("stream-open@test.com", "MERCHANT", null);
        createStore(token, "Open Stream", "open-stream-store");

        // With a valid token the SSE request starts async (the stream is held open).
        mockMvc.perform(get("/merchant/orders/stream").header("Authorization", "Bearer " + token))
                .andExpect(request().asyncStarted());

        // Without a token it is refused like any other merchant endpoint.
        mockMvc.perform(get("/merchant/orders/stream"))
                .andExpect(status().isUnauthorized());
    }
}
