package com.manyorder.api;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MvcResult;

import com.manyorder.api.domain.realtime.StoreStreamService;

import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * An order that actually changes a product's stock signals the store, so open shop
 * pages refresh a sold out or restored item live. The signal is keyed by merchant id
 * (the storefront stream's store key) and rides the committed transaction: a rolled
 * back order (oversell) delivers nothing, a pre-order line or a no-stock change
 * delivers nothing. StoreStreamService.publishStoreChanged is the method the
 * AFTER_COMMIT listener calls, so verifying it also proves after-commit delivery.
 */
class OrderStockSignalIntegrationTest extends IntegrationTestBase {

    @MockitoSpyBean private StoreStreamService storeStreamService;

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

    private long createManualOrder(String token, long storeId, long productId, int quantity) throws Exception {
        MvcResult r = mockMvc.perform(post("/merchant/stores/" + storeId + "/orders")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "customerName", "Walk in",
                                "phoneNumber", "+6588880000",
                                "items", List.of(Map.of("productId", productId, "quantity", quantity))))))
                .andExpect(status().isCreated()).andReturn();
        return json(r).get("id").asLong();
    }

    @Test
    void guestCheckoutWithTrackedStockSignalsTheStore() throws Exception {
        String token = registerAndGetToken("stock-guest@test.com", "MERCHANT", null);
        long storeId = createStore(token, "Guest Stock", "guest-stock");
        long productId = createProduct(token, storeId, Map.of("name", "Latte", "price", 5.0, "stock", 100));

        clearInvocations(storeStreamService); // ignore the product create signal
        guestCheckout(storeId, List.of(Map.of("productId", productId, "quantity", 1)), 201);

        verify(storeStreamService, times(1)).publishStoreChanged(eq(storeId));
    }

    @Test
    void manualOrderWithTrackedStockSignalsTheStore() throws Exception {
        String token = registerAndGetToken("stock-manual@test.com", "MERCHANT", null);
        long storeId = createStore(token, "Manual Stock", "manual-stock");
        long productId = createProduct(token, storeId, Map.of("name", "Bun", "price", 3.0, "stock", 100));

        clearInvocations(storeStreamService);
        createManualOrder(token, storeId, productId, 1);

        verify(storeStreamService, times(1)).publishStoreChanged(eq(storeId));
    }

    @Test
    void cancellingAnOrderRestocksAndSignalsTheStore() throws Exception {
        String token = registerAndGetToken("stock-cancel@test.com", "MERCHANT", null);
        long storeId = createStore(token, "Cancel Stock", "cancel-stock");
        long productId = createProduct(token, storeId, Map.of("name", "Tart", "price", 4.0, "stock", 100));
        long orderId = createManualOrder(token, storeId, productId, 1);

        clearInvocations(storeStreamService); // ignore the create signal
        patchStatus(token, storeId, orderId, "CANCELLED", 200);

        verify(storeStreamService, times(1)).publishStoreChanged(eq(storeId));
    }

    @Test
    void preOrderLineSignalsNothing() throws Exception {
        String token = registerAndGetToken("stock-preorder@test.com", "MERCHANT", null);
        long storeId = createStore(token, "Preorder Only", "preorder-only");
        long productId = createProduct(token, storeId, Map.of("name", "Preorder Cake", "price", 20.0, "preOrder", true));

        clearInvocations(storeStreamService);
        guestCheckout(storeId, List.of(Map.of("productId", productId, "quantity", 1)), 201);

        verify(storeStreamService, never()).publishStoreChanged(eq(storeId));
    }

    @Test
    void anOrderChangeThatTouchesNoStockSignalsNothing() throws Exception {
        String token = registerAndGetToken("stock-nochange@test.com", "MERCHANT", null);
        long storeId = createStore(token, "No Change", "no-change");
        long productId = createProduct(token, storeId, Map.of("name", "Roll", "price", 2.0, "stock", 100));
        long orderId = createManualOrder(token, storeId, productId, 1);

        clearInvocations(storeStreamService); // ignore the create signal
        patchStatus(token, storeId, orderId, "CONFIRMED", 200); // no restock, no stock change

        verify(storeStreamService, never()).publishStoreChanged(eq(storeId));
    }

    @Test
    void aRolledBackOversellCheckoutSignalsNothing() throws Exception {
        String token = registerAndGetToken("stock-rollback@test.com", "MERCHANT", null);
        long storeId = createStore(token, "Rollback Store", "rollback-store");
        // First line decrements (and publishes inside the transaction); second line
        // oversells and throws, rolling the whole checkout back so AFTER_COMMIT never
        // fires and no signal is delivered.
        long okProduct = createProduct(token, storeId, Map.of("name", "In Stock", "price", 5.0, "stock", 100));
        long shortProduct = createProduct(token, storeId, Map.of("name", "Nearly Out", "price", 5.0, "stock", 1));

        clearInvocations(storeStreamService);
        guestCheckout(storeId, List.of(
                Map.of("productId", okProduct, "quantity", 1),
                Map.of("productId", shortProduct, "quantity", 2)), 400);

        verify(storeStreamService, never()).publishStoreChanged(eq(storeId));
    }
}
