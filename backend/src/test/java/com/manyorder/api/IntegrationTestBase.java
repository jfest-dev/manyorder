package com.manyorder.api;

import java.util.HashMap;
import java.util.Map;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
public abstract class IntegrationTestBase {

    @Autowired protected MockMvc mockMvc;
    protected final ObjectMapper objectMapper = new ObjectMapper();

    /** Per-store placeholder product, so helper-created orders carry one line
     *  (the server now rejects item-less orders). */
    private final Map<Long, Long> placeholderProductByStore = new HashMap<>();

    /**
     * Password for the seeded demo accounts (admin, merchant, staff). Must match
     * app.demo.password in src/test/resources/application.yml. Test-only fixture, not
     * a real credential; 12+ chars with no spaces so it satisfies the DEMO_PASSWORD rule.
     */
    protected static final String SEED_DEMO_PASSWORD = "test-only-password-123";

    protected JsonNode json(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString());
    }

    protected String registerAndGetToken(String email, String role, String storeSlug) throws Exception {
        Map<String, Object> body = new HashMap<>();
        body.put("fullName", "Test " + role);
        body.put("email", email);
        body.put("password", "password123");
        body.put("role", role);
        if (storeSlug != null) body.put("storeSlug", storeSlug);

        MvcResult result = mockMvc.perform(post("/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isOk())
                .andReturn();
        return json(result).get("token").asText();
    }

    protected String loginAndGetToken(String email, String password) throws Exception {
        MvcResult result = mockMvc.perform(post("/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                Map.of("email", email, "password", password))))
                .andExpect(status().isOk())
                .andReturn();
        return json(result).get("token").asText();
    }

    protected long createStore(String token, String name, String slug) throws Exception {
        Map<String, Object> body = new HashMap<>();
        body.put("storeName", name);
        if (slug != null) body.put("slug", slug);

        MvcResult result = mockMvc.perform(post("/merchant/stores")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isCreated())
                .andReturn();
        return json(result).get("id").asLong();
    }

    protected long createManualOrder(String token, long storeId, String customerName, String phone) throws Exception {
        long productId = placeholderProduct(token, storeId);
        MvcResult result = mockMvc.perform(post("/merchant/stores/" + storeId + "/orders")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "customerName", customerName,
                                "phoneNumber", phone,
                                "items", java.util.List.of(Map.of("productId", productId, "quantity", 1))))))
                .andExpect(status().isCreated())
                .andReturn();
        return json(result).get("id").asLong();
    }

    /** A manual DELIVERY order (with an address), for flows that reach the delivery stages. */
    protected long createDeliveryOrder(String token, long storeId, String customerName, String phone) throws Exception {
        long productId = placeholderProduct(token, storeId);
        MvcResult result = mockMvc.perform(post("/merchant/stores/" + storeId + "/orders")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "customerName", customerName,
                                "phoneNumber", phone,
                                "orderType", "DELIVERY",
                                "deliveryAddress", "1 Test Road",
                                "items", java.util.List.of(Map.of("productId", productId, "quantity", 1))))))
                .andExpect(status().isCreated())
                .andReturn();
        return json(result).get("id").asLong();
    }

    /** Lazily create (once per store) a free placeholder product used to give
     *  helper orders a line without changing their total. */
    private long placeholderProduct(String token, long storeId) throws Exception {
        Long cached = placeholderProductByStore.get(storeId);
        if (cached != null) return cached;
        long id = json(mockMvc.perform(post("/merchant/stores/" + storeId + "/products")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                Map.of("name", "Order item", "description", "placeholder",
                                        "price", 1, "stock", 1_000_000))))
                .andExpect(status().isCreated())
                .andReturn()).get("id").asLong();
        placeholderProductByStore.put(storeId, id);
        return id;
    }

    protected void patchStatus(String token, long storeId, long orderId, String status, int expected) throws Exception {
        mockMvc.perform(patch("/merchant/stores/" + storeId + "/orders/" + orderId + "/status")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"" + status + "\"}"))
                .andExpect(status().is(expected));
    }

    /** Mark an order paid (a sale needs a paid order, so revenue and units-sold counts
     *  only include paid orders). */
    protected void payOrder(String token, long storeId, long orderId) throws Exception {
        mockMvc.perform(patch("/merchant/stores/" + storeId + "/orders/" + orderId + "/payment-status")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"paymentStatus\":\"PAID\"}"))
                .andExpect(status().isOk());
    }

    protected MvcResult getWithToken(String url, String token, int expected) throws Exception {
        return mockMvc.perform(get(url).header("Authorization", "Bearer " + token))
                .andExpect(status().is(expected))
                .andReturn();
    }
}
