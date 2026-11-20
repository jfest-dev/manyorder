package com.manyorder.api;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Manual order entry guards — Module: Add Order. */
class ManualOrderValidationIntegrationTest extends IntegrationTestBase {

    private long createProduct(String token, long storeId, String name, double price) throws Exception {
        return json(mockMvc.perform(post("/merchant/stores/" + storeId + "/products")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                Map.of("name", name, "description", "x", "price", price, "stock", 1000))))
                .andExpect(status().isCreated())
                .andReturn()).get("id").asLong();
    }

    @Test
    void manualOrder_withNoItems_isRejectedWithAPlainMessage() throws Exception {
        String token = registerAndGetToken("empty-order@test.com", "MERCHANT", null);
        long storeId = createStore(token, "No Empty", "no-empty");

        // A named customer but no items at all.
        mockMvc.perform(post("/merchant/stores/" + storeId + "/orders")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("customerName", "Walk In"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Add at least one item to the order."));

        // An explicitly empty items list is refused the same way.
        mockMvc.perform(post("/merchant/stores/" + storeId + "/orders")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                Map.of("customerName", "Walk In", "items", List.of()))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Add at least one item to the order."));
    }

    @Test
    void manualOrder_withOneItem_isCreated() throws Exception {
        String token = registerAndGetToken("ok-order@test.com", "MERCHANT", null);
        long storeId = createStore(token, "Has Item", "has-item");
        long productId = createProduct(token, storeId, "Latte", 5.00);

        mockMvc.perform(post("/merchant/stores/" + storeId + "/orders")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "customerName", "Walk In",
                                "items", List.of(Map.of("productId", productId, "quantity", 1))))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").exists());
    }
}
