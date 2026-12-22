package com.manyorder.api;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import com.manyorder.api.domain.storefront.ProductUnavailableException;

import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Checkout hardening: the store's item-notes setting is enforced server side (a note
 * from a stale page is dropped silently, never a failed order), and a product
 * deactivated after the page loaded is rejected with a specific, coded error.
 */
class StorefrontCheckoutHardeningIntegrationTest extends IntegrationTestBase {

    private long createProduct(String token, long storeId, Map<String, Object> body) throws Exception {
        MvcResult r = mockMvc.perform(post("/merchant/stores/" + storeId + "/products")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isCreated()).andReturn();
        return json(r).get("id").asLong();
    }

    private MvcResult guestCheckout(long storeId, List<Map<String, Object>> items, int expected) throws Exception {
        return mockMvc.perform(post("/public/checkout")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "merchantId", storeId,
                                "customerName", "Guest",
                                "customerPhone", "+6588881234",
                                "fulfilmentMethod", "PICKUP",
                                "items", items))))
                .andExpect(status().is(expected)).andReturn();
    }

    @Test
    void keepsItemNotesWhenTheStoreAllowsThem() throws Exception {
        String token = registerAndGetToken("notes-on@test.com", "MERCHANT", null);
        long storeId = createStore(token, "Notes On", "notes-on-store");
        long productId = createProduct(token, storeId, Map.of("name", "Latte", "price", 5.0, "stock", 100));

        guestCheckout(storeId, List.of(Map.of("productId", productId, "quantity", 1, "notes", "extra hot")), 201);

        mockMvc.perform(get("/merchant/stores/" + storeId + "/orders").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].items[0].notes").value("extra hot"));
    }

    @Test
    void dropsItemNotesSilentlyWhenTheStoreDisablesThem() throws Exception {
        String token = registerAndGetToken("notes-off@test.com", "MERCHANT", null);
        long storeId = createStore(token, "Notes Off", "notes-off-store");
        long productId = createProduct(token, storeId, Map.of("name", "Latte", "price", 5.0, "stock", 100));

        // Merchant turns item notes off after the shop page (with a note) was loaded.
        mockMvc.perform(patch("/merchant/stores/" + storeId)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("itemNotesEnabled", false))))
                .andExpect(status().isOk());

        // The order still succeeds; the stale note is simply dropped.
        guestCheckout(storeId, List.of(Map.of("productId", productId, "quantity", 1, "notes", "extra hot")), 201);

        mockMvc.perform(get("/merchant/stores/" + storeId + "/orders").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].items[0].notes").doesNotExist());
    }

    @Test
    void rejectsADeactivatedProductWithANamedCodedError() throws Exception {
        String token = registerAndGetToken("deactivated@test.com", "MERCHANT", null);
        long storeId = createStore(token, "Deactivated", "deactivated-store");
        long productId = createProduct(token, storeId, Map.of("name", "Seasonal Loaf", "price", 8.0, "stock", 100));

        // Merchant deactivates the product after the shop page loaded.
        mockMvc.perform(patch("/merchant/stores/" + storeId + "/products/" + productId + "/deactivate")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk());

        mockMvc.perform(post("/public/checkout")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "merchantId", storeId,
                                "customerName", "Guest",
                                "customerPhone", "+6588881234",
                                "fulfilmentMethod", "PICKUP",
                                "items", List.of(Map.of("productId", productId, "quantity", 1))))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message", containsString("Seasonal Loaf")))
                .andExpect(jsonPath("$.code").value(ProductUnavailableException.CODE));
    }
}
