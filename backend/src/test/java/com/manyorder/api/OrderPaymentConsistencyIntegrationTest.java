package com.manyorder.api;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MvcResult;

import com.fasterxml.jackson.databind.JsonNode;

import com.manyorder.api.domain.realtime.StoreStreamService;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Order status and payment stay consistent: a refund only on a paid order, a refund on a
 * still-active order also cancels and restocks (and signals the store) through the same
 * cancel path, a refund on a finished order changes only the payment, cancelling a paid
 * order can refund in the same step, and finishing an unpaid order can mark it paid.
 */
class OrderPaymentConsistencyIntegrationTest extends IntegrationTestBase {

    @MockitoSpyBean private StoreStreamService storeStreamService;

    private long createProduct(String token, long storeId, int stock) throws Exception {
        MvcResult r = mockMvc.perform(post("/merchant/stores/" + storeId + "/products")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                Map.of("name", "Latte", "price", 6.0, "stock", stock))))
                .andExpect(status().isCreated()).andReturn();
        return json(r).get("id").asLong();
    }

    private long order(String token, long storeId, long productId, int qty) throws Exception {
        MvcResult r = mockMvc.perform(post("/merchant/stores/" + storeId + "/orders")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "customerName", "Walk In", "phoneNumber", "+6588880000",
                                "items", List.of(Map.of("productId", productId, "quantity", qty))))))
                .andExpect(status().isCreated()).andReturn();
        return json(r).get("id").asLong();
    }

    private MvcResult patchStatusBody(String token, long storeId, long orderId, Map<String, Object> body,
                                      int expected) throws Exception {
        return mockMvc.perform(patch("/merchant/stores/" + storeId + "/orders/" + orderId + "/status")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().is(expected)).andReturn();
    }

    private MvcResult refund(String token, long storeId, long orderId, int expected) throws Exception {
        return mockMvc.perform(patch("/merchant/stores/" + storeId + "/orders/" + orderId + "/payment-status")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"paymentStatus\":\"REFUNDED\"}"))
                .andExpect(status().is(expected)).andReturn();
    }

    private JsonNode getOrder(String token, long storeId, long orderId) throws Exception {
        return json(getWithToken("/merchant/stores/" + storeId + "/orders/" + orderId, token, 200));
    }

    private int stock(String token, long storeId, long productId) throws Exception {
        return json(getWithToken("/merchant/stores/" + storeId + "/products/" + productId, token, 200))
                .get("stock").asInt();
    }

    @Test
    void refundIsRejected_whenTheOrderIsNotPaid() throws Exception {
        String t = registerAndGetToken("pay-unpaid@test.com", "MERCHANT", null);
        long storeId = createStore(t, "Store", "pay-unpaid-store");
        long productId = createProduct(t, storeId, 10);
        long orderId = order(t, storeId, productId, 1);

        // Unpaid order cannot be refunded: 400 with the stable error code.
        MvcResult r = refund(t, storeId, orderId, 400);
        assertEquals("REFUND_REQUIRES_PAID", json(r).get("code").asText());
        // Nothing changed: still unpaid and still pending.
        JsonNode o = getOrder(t, storeId, orderId);
        assertEquals("UNPAID", o.get("paymentStatus").asText());
        assertEquals("PENDING", o.get("status").asText());
    }

    @Test
    void refundOnAnActivePaidOrder_cancelsRestocksAndSignalsTheStore() throws Exception {
        String t = registerAndGetToken("pay-active@test.com", "MERCHANT", null);
        long storeId = createStore(t, "Store", "pay-active-store");
        long productId = createProduct(t, storeId, 10);
        long orderId = order(t, storeId, productId, 3); // stock 10 -> 7
        assertEquals(7, stock(t, storeId, productId));

        payOrder(t, storeId, orderId);
        patchStatus(t, storeId, orderId, "CONFIRMED", 200); // still active

        clearInvocations(storeStreamService);
        refund(t, storeId, orderId, 200);

        JsonNode o = getOrder(t, storeId, orderId);
        assertEquals("CANCELLED", o.get("status").asText(), "refund on an active order also cancels it");
        assertEquals("REFUNDED", o.get("paymentStatus").asText());
        assertEquals(10, stock(t, storeId, productId), "the order's units are returned to stock");
        verify(storeStreamService, atLeastOnce()).publishStoreChanged(eq(storeId));
    }

    @Test
    void refundOnAFinishedOrder_changesOnlyThePayment() throws Exception {
        String t = registerAndGetToken("pay-finished@test.com", "MERCHANT", null);
        long storeId = createStore(t, "Store", "pay-finished-store");
        long productId = createProduct(t, storeId, 10);
        long orderId = order(t, storeId, productId, 2); // stock 10 -> 8

        payOrder(t, storeId, orderId);
        for (String s : List.of("CONFIRMED", "PREPARING", "READY", "COMPLETED")) {
            patchStatus(t, storeId, orderId, s, 200);
        }
        refund(t, storeId, orderId, 200);

        JsonNode o = getOrder(t, storeId, orderId);
        assertEquals("COMPLETED", o.get("status").asText(), "a completed order keeps its status");
        assertEquals("REFUNDED", o.get("paymentStatus").asText());
        assertEquals(8, stock(t, storeId, productId), "a completed refund does not restock");
    }

    @Test
    void cancellingAPaidOrder_canRefundInTheSameStep_orLeaveItPaid() throws Exception {
        String t = registerAndGetToken("pay-cancel@test.com", "MERCHANT", null);
        long storeId = createStore(t, "Store", "pay-cancel-store");
        long productId = createProduct(t, storeId, 50);

        long withRefund = order(t, storeId, productId, 1);
        payOrder(t, storeId, withRefund);
        patchStatusBody(t, storeId, withRefund, Map.of("status", "CANCELLED", "refund", true), 200);
        JsonNode a = getOrder(t, storeId, withRefund);
        assertEquals("CANCELLED", a.get("status").asText());
        assertEquals("REFUNDED", a.get("paymentStatus").asText());

        long noRefund = order(t, storeId, productId, 1);
        payOrder(t, storeId, noRefund);
        patchStatusBody(t, storeId, noRefund, Map.of("status", "CANCELLED", "refund", false), 200);
        JsonNode b = getOrder(t, storeId, noRefund);
        assertEquals("CANCELLED", b.get("status").asText());
        assertEquals("PAID", b.get("paymentStatus").asText(), "without the flag a cancelled paid order stays paid");
    }

    @Test
    void finishingAnUnpaidOrder_canMarkItPaid_andIsIgnoredWhenAlreadyPaid() throws Exception {
        String t = registerAndGetToken("pay-finish@test.com", "MERCHANT", null);
        long storeId = createStore(t, "Store", "pay-finish-store");
        long productId = createProduct(t, storeId, 50);

        long unpaid = order(t, storeId, productId, 1);
        for (String s : List.of("CONFIRMED", "PREPARING", "READY")) {
            patchStatus(t, storeId, unpaid, s, 200);
        }
        patchStatusBody(t, storeId, unpaid, Map.of("status", "COMPLETED", "markPaid", true), 200);
        JsonNode o = getOrder(t, storeId, unpaid);
        assertEquals("COMPLETED", o.get("status").asText());
        assertEquals("PAID", o.get("paymentStatus").asText(), "finishing with markPaid records the payment");

        // An already-paid order keeps PAID (the flag is ignored, no error).
        long paid = order(t, storeId, productId, 1);
        payOrder(t, storeId, paid);
        for (String s : List.of("CONFIRMED", "PREPARING", "READY")) {
            patchStatus(t, storeId, paid, s, 200);
        }
        patchStatusBody(t, storeId, paid, Map.of("status", "COMPLETED", "markPaid", true), 200);
        assertEquals("PAID", getOrder(t, storeId, paid).get("paymentStatus").asText());
    }
}
