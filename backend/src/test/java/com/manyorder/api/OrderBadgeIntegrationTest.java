package com.manyorder.api;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import com.fasterxml.jackson.databind.JsonNode;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The sidebar "needs attention" badge: per-store count of storefront orders still
 * waiting for the merchant to act (PENDING) plus new WhatsApp requests, via
 * /merchant/orders/unseen-counts. The order part is not tied to the "seen" timestamp:
 * it drops only when an order leaves PENDING (confirm, cancel, ...), so mark-seen no
 * longer changes it; the WhatsApp request part is still cleared by mark-seen. Manual
 * and cancelled orders don't count; counts are isolated per store and per owner; staff
 * see only their own store.
 */
class OrderBadgeIntegrationTest extends IntegrationTestBase {

    // ---------- helpers ----------

    private long createProduct(String token, long storeId, int stock) throws Exception {
        MvcResult r = mockMvc.perform(post("/merchant/stores/" + storeId + "/products")
                        .header("Authorization", "Bearer " + token).contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("name", "Item", "price", 5.00, "stock", stock))))
                .andExpect(status().isCreated()).andReturn();
        return json(r).get("id").asLong();
    }

    /** A customer places a storefront order (source STOREFRONT). */
    private long placeStorefrontOrder(long merchantId, long productId, String phone) throws Exception {
        MvcResult r = mockMvc.perform(post("/public/checkout").contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "merchantId", merchantId, "customerName", "Guest", "customerPhone", phone,
                                "fulfilmentMethod", "PICKUP",
                                "items", List.of(Map.of("productId", productId, "quantity", 1))))))
                .andExpect(status().isCreated()).andReturn();
        return json(r).get("orderId").asLong();
    }

    /** The merchant enters an order manually (source MANUAL). */
    private void createManualOrder(String token, long storeId, long productId) throws Exception {
        mockMvc.perform(post("/merchant/stores/" + storeId + "/orders")
                        .header("Authorization", "Bearer " + token).contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "customerName", "Walk-in", "phoneNumber", "+6590000000",
                                "items", List.of(Map.of("productId", productId, "quantity", 1))))))
                .andExpect(status().isCreated());
    }

    /** This store's unseen count from the cross-store overview endpoint. */
    private long unseenCount(String token, long storeId) throws Exception {
        JsonNode arr = json(getWithToken("/merchant/orders/unseen-counts", token, 200));
        for (JsonNode n : arr) {
            if (n.get("storeId").asLong() == storeId) return n.get("count").asLong();
        }
        throw new AssertionError("store " + storeId + " not in unseen-counts: " + arr);
    }

    private void markSeen(String token, long storeId, int expectedStatus) throws Exception {
        mockMvc.perform(patch("/merchant/stores/" + storeId + "/orders/mark-seen")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().is(expectedStatus));
    }

    private void setStatus(String token, long storeId, long orderId, String status) throws Exception {
        mockMvc.perform(patch("/merchant/stores/" + storeId + "/orders/" + orderId + "/status")
                        .header("Authorization", "Bearer " + token).contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("status", status))))
                .andExpect(status().isOk());
    }

    private void cancel(String token, long storeId, long orderId) throws Exception {
        setStatus(token, storeId, orderId, "CANCELLED");
    }

    /** Set this store's checkout mode and WhatsApp number (so it can take requests). */
    private void setCheckout(String token, long storeId, String mode, String phone) throws Exception {
        mockMvc.perform(patch("/merchant/stores/" + storeId)
                        .header("Authorization", "Bearer " + token).contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("checkoutMode", mode, "storePhone", phone))))
                .andExpect(status().isOk());
    }

    /** A customer sends a WhatsApp order request (a lead, never an order). */
    private void createWhatsappRequest(String slug, long productId, String refCode) throws Exception {
        mockMvc.perform(post("/public/stores/" + slug + "/whatsapp-requests")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "refCode", refCode, "customerName", "Req Buyer", "customerPhone", "90000001",
                                "fulfilmentMethod", "PICKUP",
                                "items", List.of(Map.of("productId", productId, "quantity", 1))))))
                .andExpect(status().isCreated());
    }

    // ---------- tests ----------

    @Test
    void unseenCount_countsStorefrontOrders() throws Exception {
        String token = registerAndGetToken("badge-count@test.com", "MERCHANT", null);
        long storeId = createStore(token, "Badge", "badge-count-store");
        long productId = createProduct(token, storeId, 100);

        assertEquals(0, unseenCount(token, storeId), "no orders yet");
        placeStorefrontOrder(storeId, productId, "+6591111111");
        placeStorefrontOrder(storeId, productId, "+6592222222");
        assertEquals(2, unseenCount(token, storeId), "two storefront orders are unseen");
    }

    @Test
    void manualOrders_areNotCounted() throws Exception {
        String token = registerAndGetToken("badge-manual@test.com", "MERCHANT", null);
        long storeId = createStore(token, "Manual", "badge-manual-store");
        long productId = createProduct(token, storeId, 100);

        createManualOrder(token, storeId, productId); // merchant-entered: they already know
        assertEquals(0, unseenCount(token, storeId), "manual orders never badge");
    }

    @Test
    void cancelledStorefrontOrder_isNotCounted() throws Exception {
        String token = registerAndGetToken("badge-cancel@test.com", "MERCHANT", null);
        long storeId = createStore(token, "Cancel", "badge-cancel-store");
        long productId = createProduct(token, storeId, 100);

        long orderId = placeStorefrontOrder(storeId, productId, "+6593333333");
        assertEquals(1, unseenCount(token, storeId));
        cancel(token, storeId, orderId);
        assertEquals(0, unseenCount(token, storeId), "a cancelled order drops out of the count");
    }

    @Test
    void markSeen_doesNotChangeTheOrderCount() throws Exception {
        String token = registerAndGetToken("badge-seen@test.com", "MERCHANT", null);
        long storeId = createStore(token, "Seen", "badge-seen-store");
        long productId = createProduct(token, storeId, 100);

        placeStorefrontOrder(storeId, productId, "+6594444444");
        assertEquals(1, unseenCount(token, storeId));

        // Opening the Orders screen (mark-seen) no longer clears the order count: the
        // order is still PENDING, so it still needs the merchant to act.
        markSeen(token, storeId, 200);
        assertEquals(1, unseenCount(token, storeId), "mark-seen leaves still-pending orders counted");
    }

    @Test
    void confirmingAnOrder_lowersTheCount() throws Exception {
        String token = registerAndGetToken("badge-confirm@test.com", "MERCHANT", null);
        long storeId = createStore(token, "Confirm", "badge-confirm-store");
        long productId = createProduct(token, storeId, 100);

        long orderId = placeStorefrontOrder(storeId, productId, "+6594440000");
        assertEquals(1, unseenCount(token, storeId));
        // Moving the order out of PENDING is what drops the badge.
        setStatus(token, storeId, orderId, "CONFIRMED");
        assertEquals(0, unseenCount(token, storeId), "a confirmed order no longer waits for the merchant");
    }

    @Test
    void confirmedAndCompletedOrders_areNotCounted() throws Exception {
        String token = registerAndGetToken("badge-done@test.com", "MERCHANT", null);
        long storeId = createStore(token, "Done", "badge-done-store");
        long productId = createProduct(token, storeId, 100);

        long a = placeStorefrontOrder(storeId, productId, "+6594441111");
        long b = placeStorefrontOrder(storeId, productId, "+6594442222");
        assertEquals(2, unseenCount(token, storeId));
        setStatus(token, storeId, a, "CONFIRMED");
        setStatus(token, storeId, b, "CONFIRMED");
        setStatus(token, storeId, b, "PREPARING");
        setStatus(token, storeId, b, "READY");
        setStatus(token, storeId, b, "COMPLETED");
        assertEquals(0, unseenCount(token, storeId), "neither a confirmed nor a completed order counts");
    }

    @Test
    void anotherMerchantsOrders_areNotCounted() throws Exception {
        String me = registerAndGetToken("badge-mine@test.com", "MERCHANT", null);
        long myStore = createStore(me, "Mine", "badge-mine-store");
        long myProduct = createProduct(me, myStore, 100);

        String other = registerAndGetToken("badge-theirs@test.com", "MERCHANT", null);
        long theirStore = createStore(other, "Theirs", "badge-theirs-store");
        long theirProduct = createProduct(other, theirStore, 100);
        placeStorefrontOrder(theirStore, theirProduct, "+6594443333"); // their pending order

        assertEquals(0, unseenCount(me, myStore), "another owner's pending order never counts here");
        placeStorefrontOrder(myStore, myProduct, "+6594444444");
        assertEquals(1, unseenCount(me, myStore), "only my own store's pending orders count");
    }

    @Test
    void counts_areIsolatedPerStore() throws Exception {
        String token = registerAndGetToken("badge-multi@test.com", "MERCHANT", null);
        long storeA = createStore(token, "A", "badge-multi-a");
        long storeB = createStore(token, "B", "badge-multi-b");
        long prodA = createProduct(token, storeA, 100);
        long prodB = createProduct(token, storeB, 100);

        placeStorefrontOrder(storeA, prodA, "+6596666666");
        placeStorefrontOrder(storeB, prodB, "+6597777777");
        placeStorefrontOrder(storeB, prodB, "+6598888888");

        // The overview returns both stores with their own counts.
        JsonNode arr = json(getWithToken("/merchant/orders/unseen-counts", token, 200));
        assertEquals(2, arr.size(), "both owned stores are listed");
        assertEquals(1, unseenCount(token, storeA));
        assertEquals(2, unseenCount(token, storeB));

        // Mark-seen no longer changes the order count (the orders are still pending),
        // and one store's count never affects another's.
        markSeen(token, storeA, 200);
        assertEquals(1, unseenCount(token, storeA));
        assertEquals(2, unseenCount(token, storeB));
    }

    @Test
    void orderResponse_exposesSource_forTheNewTag() throws Exception {
        String token = registerAndGetToken("badge-source@test.com", "MERCHANT", null);
        long storeId = createStore(token, "Src", "badge-source-store");
        long productId = createProduct(token, storeId, 100);
        placeStorefrontOrder(storeId, productId, "+6591230000"); // STOREFRONT, starts PENDING
        createManualOrder(token, storeId, productId);            // MANUAL

        JsonNode arr = json(getWithToken("/merchant/stores/" + storeId + "/orders", token, 200));
        boolean storefrontPending = false;
        boolean manualPresent = false;
        for (JsonNode o : arr) {
            String source = o.get("source").asText();
            if ("STOREFRONT".equals(source) && "PENDING".equals(o.get("status").asText())) storefrontPending = true;
            if ("MANUAL".equals(source)) manualPresent = true;
        }
        // The frontend "New" tag = source STOREFRONT && status PENDING; manual orders never tag.
        assertTrue(storefrontPending, "storefront order exposes source=STOREFRONT and is PENDING (New)");
        assertTrue(manualPresent, "manual order exposes source=MANUAL");
    }

    @Test
    void unseenCount_includesNewWhatsappRequests_andClearsOnMarkSeen() throws Exception {
        String token = registerAndGetToken("badge-wa@test.com", "MERCHANT", null);
        long storeId = createStore(token, "WA", "badge-wa-store");
        long productId = createProduct(token, storeId, 100);
        setCheckout(token, storeId, "BOTH", "6591234567");

        assertEquals(0, unseenCount(token, storeId), "nothing new yet");
        createWhatsappRequest("badge-wa-store", productId, "WAREQ1");
        assertEquals(1, unseenCount(token, storeId), "a new WhatsApp request lights the dot");

        markSeen(token, storeId, 200);
        assertEquals(0, unseenCount(token, storeId), "opening Orders clears the request dot");
    }

    @Test
    void appOnlyStore_doesNotCountWhatsappRequests() throws Exception {
        String token = registerAndGetToken("badge-apponly@test.com", "MERCHANT", null);
        long storeId = createStore(token, "AppOnly", "badge-apponly-store");
        long productId = createProduct(token, storeId, 100);

        // Receive a request while the store takes WhatsApp orders...
        setCheckout(token, storeId, "BOTH", "6591234567");
        createWhatsappRequest("badge-apponly-store", productId, "WAREQ2");
        assertEquals(1, unseenCount(token, storeId));

        // ...then switch to App only: the request no longer lights the dot.
        setCheckout(token, storeId, "APP_ONLY", "6591234567");
        assertEquals(0, unseenCount(token, storeId), "App-only stores never show the request dot");
    }

    @Test
    void whatsappRequest_doesNotCountInOrdersOrCustomers() throws Exception {
        String token = registerAndGetToken("badge-noleak@test.com", "MERCHANT", null);
        long storeId = createStore(token, "NoLeak", "badge-noleak-store");
        long productId = createProduct(token, storeId, 100);
        setCheckout(token, storeId, "BOTH", "6591234567");
        createWhatsappRequest("badge-noleak-store", productId, "WAREQ3");

        // A request is a lead, not an order: the dashboard's orders and customers are untouched.
        JsonNode orders = json(getWithToken("/merchant/stores/" + storeId + "/orders", token, 200));
        assertEquals(0, orders.size(), "a request creates no order");
        JsonNode customers = json(getWithToken("/merchant/stores/" + storeId + "/customers", token, 200));
        assertEquals(0, customers.size(), "a request creates no customer");
    }

    @Test
    void staff_seeOnlyTheirStore_andCannotMarkAnother() throws Exception {
        String owner = registerAndGetToken("badge-owner@test.com", "MERCHANT", null);
        long storeA = createStore(owner, "StaffStore", "badge-staff-store");
        long storeB = createStore(owner, "OtherStore", "badge-other-store");
        long prodA = createProduct(owner, storeA, 100);
        placeStorefrontOrder(storeA, prodA, "+6591212121");

        String staff = registerAndGetToken("badge-staff@test.com", "STAFF", "badge-staff-store");

        // Staff overview lists only their assigned store, with its count.
        JsonNode arr = json(getWithToken("/merchant/orders/unseen-counts", staff, 200));
        assertEquals(1, arr.size(), "staff see only their one store");
        assertEquals(storeA, arr.get(0).get("storeId").asLong());
        assertEquals(1, arr.get(0).get("count").asLong());

        // Staff may mark their own store seen (clears the WhatsApp request part), but
        // not another store. Non-members get 404 (the app hides store existence), same
        // as reading that store's orders. Mark-seen does not change the pending order
        // count, so their store's one pending order still counts afterwards.
        markSeen(staff, storeA, 200);
        assertEquals(1, unseenCount(staff, storeA));
        markSeen(staff, storeB, 404);
    }
}
