package com.manyorder.api;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import com.manyorder.api.domain.storefront.PaymentMethodNotAllowedException;

import static org.hamcrest.Matchers.contains;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Per-store payment options: the merchant picks which labels customers see for
 * pickup and for delivery, with separate sets for SGD and IDR shops. Labels only,
 * no payment integration.
 */
class PaymentOptionsIntegrationTest extends IntegrationTestBase {

    private long createStoreWithCurrency(String token, String name, String slug, String currency) throws Exception {
        MvcResult r = mockMvc.perform(post("/merchant/stores")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "storeName", name, "slug", slug, "currency", currency))))
                .andExpect(status().isCreated()).andReturn();
        return json(r).get("id").asLong();
    }

    private long createProduct(String token, long storeId, String name) throws Exception {
        MvcResult r = mockMvc.perform(post("/merchant/stores/" + storeId + "/products")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("name", name, "price", 5.0, "stock", 100))))
                .andExpect(status().isCreated()).andReturn();
        return json(r).get("id").asLong();
    }

    private void patchStore(String token, long storeId, Map<String, Object> body, int expected) throws Exception {
        mockMvc.perform(patch("/merchant/stores/" + storeId)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().is(expected));
    }

    private MvcResult checkout(long storeId, long productId, String fulfilment, String paymentMethod, int expected) throws Exception {
        var body = new java.util.HashMap<String, Object>();
        body.put("merchantId", storeId);
        body.put("customerName", "Guest");
        body.put("customerPhone", "+6588881234");
        body.put("fulfilmentMethod", fulfilment);
        if (paymentMethod != null) body.put("paymentMethod", paymentMethod);
        body.put("items", List.of(Map.of("productId", productId, "quantity", 1)));
        return mockMvc.perform(post("/public/checkout")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().is(expected)).andReturn();
    }

    @Test
    void storeWithNothingSetAcceptsEveryCurrencyOption() throws Exception {
        String token = registerAndGetToken("pay-default@test.com", "MERCHANT", null);
        long storeId = createStoreWithCurrency(token, "Default Pay", "default-pay", "SGD");
        String slug = "default-pay";
        long productId = createProduct(token, storeId, "Latte");

        checkout(storeId, productId, "PICKUP", "PayNow", 201);
        checkout(storeId, productId, "PICKUP", "Cash", 201);

        // Public response exposes the full SGD set as effective for both types.
        mockMvc.perform(get("/public/stores/" + slug))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pickupPaymentOptions", contains("PayNow", "Cash", "Bank Transfer")))
                .andExpect(jsonPath("$.deliveryPaymentOptions", contains("PayNow", "Cash", "Bank Transfer")))
                .andExpect(jsonPath("$.paymentOptions", contains("PayNow", "Cash", "Bank Transfer")));
    }

    @Test
    void allOptionsOnBehavesLikeTheDefault() throws Exception {
        String token = registerAndGetToken("pay-allon@test.com", "MERCHANT", null);
        long storeId = createStoreWithCurrency(token, "All On", "all-on-pay", "SGD");
        long productId = createProduct(token, storeId, "Latte");

        patchStore(token, storeId, Map.of(
                "pickupPaymentOptions", List.of("PayNow", "Cash", "Bank Transfer"),
                "deliveryPaymentOptions", List.of("PayNow", "Cash", "Bank Transfer")), 200);

        checkout(storeId, productId, "PICKUP", "PayNow", 201);
        checkout(storeId, productId, "DELIVERY", "Bank Transfer", 201);
    }

    @Test
    void methodOffForOneTypeIsRefusedThereButAllowedForTheOther() throws Exception {
        String token = registerAndGetToken("pay-split@test.com", "MERCHANT", null);
        long storeId = createStoreWithCurrency(token, "Split Pay", "split-pay", "SGD");
        long productId = createProduct(token, storeId, "Latte");

        // PayNow off for pickup, on for delivery.
        patchStore(token, storeId, Map.of(
                "pickupPaymentOptions", List.of("Cash"),
                "deliveryPaymentOptions", List.of("PayNow", "Cash", "Bank Transfer")), 200);

        MvcResult refused = checkout(storeId, productId, "PICKUP", "PayNow", 400);
        org.junit.jupiter.api.Assertions.assertEquals(
                PaymentMethodNotAllowedException.CODE, json(refused).get("code").asText());

        checkout(storeId, productId, "PICKUP", "Cash", 201);     // still on for pickup
        checkout(storeId, productId, "DELIVERY", "PayNow", 201);  // on for delivery

        mockMvc.perform(get("/public/stores/split-pay"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pickupPaymentOptions", contains("Cash")))
                .andExpect(jsonPath("$.deliveryPaymentOptions", contains("PayNow", "Cash", "Bank Transfer")));
    }

    @Test
    void sgdAndIdrOptionSetsAreSeparate() throws Exception {
        String token = registerAndGetToken("pay-currency@test.com", "MERCHANT", null);
        long sgd = createStoreWithCurrency(token, "SGD Shop", "sgd-shop", "SGD");
        long idr = createStoreWithCurrency(token, "IDR Shop", "idr-shop", "IDR");
        long idrProduct = createProduct(token, idr, "Kopi");

        // QRIS is an IDR-only option: rejected on an SGD store, accepted on IDR.
        patchStore(token, sgd, Map.of("pickupPaymentOptions", List.of("QRIS")), 400);
        patchStore(token, idr, Map.of("pickupPaymentOptions", List.of("QRIS")), 200);

        checkout(idr, idrProduct, "PICKUP", "QRIS", 201);
        checkout(idr, idrProduct, "PICKUP", "PayNow", 400); // PayNow is not an IDR option

        mockMvc.perform(get("/public/stores/idr-shop"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.paymentOptions", contains("QRIS", "Bank Transfer", "E-wallet", "Cash")))
                .andExpect(jsonPath("$.pickupPaymentOptions", contains("QRIS")));
    }

    @Test
    void unknownOptionNameIsRejectedOnSave() throws Exception {
        String token = registerAndGetToken("pay-unknown@test.com", "MERCHANT", null);
        long storeId = createStoreWithCurrency(token, "Unknown Pay", "unknown-pay", "SGD");
        patchStore(token, storeId, Map.of("pickupPaymentOptions", List.of("Bitcoin")), 400);
    }

    @Test
    void emptyListIsRejectedForAnOfferedModeButAllowedForOneNotOffered() throws Exception {
        String token = registerAndGetToken("pay-empty@test.com", "MERCHANT", null);
        long both = createStoreWithCurrency(token, "Both Modes", "both-modes-pay", "SGD");
        // BOTH offers pickup and delivery, so an empty list is rejected for either.
        patchStore(token, both, Map.of("pickupPaymentOptions", List.of()), 400);
        patchStore(token, both, Map.of("deliveryPaymentOptions", List.of()), 400);

        // A pickup-only store does not offer delivery, so an empty delivery list is fine.
        long pickupOnly = createStoreWithCurrency(token, "Pickup Only", "pickup-only-pay", "SGD");
        // fulfilmentMode lives on the delivery endpoint; set PICKUP_ONLY there.
        mockMvc.perform(patch("/merchant/stores/" + pickupOnly + "/delivery")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("deliveryFee", 0, "fulfilmentMode", "PICKUP_ONLY"))))
                .andExpect(status().isOk());
        patchStore(token, pickupOnly, Map.of("deliveryPaymentOptions", List.of()), 200);
    }

    @Test
    void currencyChangeKeepsTheIntersectionAndFallsBackToFullSetWhenEmpty() throws Exception {
        String token = registerAndGetToken("pay-switch@test.com", "MERCHANT", null);

        // Intersection case: PayNow + Bank Transfer, then switch to IDR -> only Bank Transfer survives.
        long a = createStoreWithCurrency(token, "Switch A", "switch-a-pay", "SGD");
        patchStore(token, a, Map.of("pickupPaymentOptions", List.of("PayNow", "Bank Transfer")), 200);
        patchStore(token, a, Map.of("currency", "IDR"), 200);
        mockMvc.perform(get("/public/stores/switch-a-pay"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pickupPaymentOptions", contains("Bank Transfer")));

        // Fallback case: only PayNow, then switch to IDR -> intersection empty -> full IDR set.
        long b = createStoreWithCurrency(token, "Switch B", "switch-b-pay", "SGD");
        patchStore(token, b, Map.of("pickupPaymentOptions", List.of("PayNow")), 200);
        patchStore(token, b, Map.of("currency", "IDR"), 200);
        mockMvc.perform(get("/public/stores/switch-b-pay"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pickupPaymentOptions", contains("QRIS", "Bank Transfer", "E-wallet", "Cash")));
    }

    @Test
    void manualOrderIsNotLimitedByTheSwitches() throws Exception {
        String token = registerAndGetToken("pay-manual@test.com", "MERCHANT", null);
        long storeId = createStoreWithCurrency(token, "Manual Pay", "manual-pay", "SGD");
        long productId = createProduct(token, storeId, "Latte");

        // PayNow off for pickup on the storefront.
        patchStore(token, storeId, Map.of("pickupPaymentOptions", List.of("Cash")), 200);

        // A manual order may still use PayNow: the switches only gate the storefront.
        mockMvc.perform(post("/merchant/stores/" + storeId + "/orders")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "customerName", "Walk In", "phoneNumber", "+6588880000",
                                "paymentMethod", "PayNow",
                                "items", List.of(Map.of("productId", productId, "quantity", 1))))))
                .andExpect(status().isCreated());
    }
}
