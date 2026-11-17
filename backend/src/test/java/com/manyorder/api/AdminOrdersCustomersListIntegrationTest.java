package com.manyorder.api;

import org.junit.jupiter.api.Test;

import com.fasterxml.jackson.databind.JsonNode;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * The admin orders and customers lists: server-side paged, filtered and searchable,
 * loading only one page at a time. PLATFORM_ADMIN only. The customers list stays
 * shop-level and never reveals an individual customer.
 *
 * <p>These lists run across every store and the shared test database carries seed data,
 * so each assertion scopes to a uniquely named store via the search term rather than
 * assuming the store is the only data present.
 */
class AdminOrdersCustomersListIntegrationTest extends IntegrationTestBase {

    // A wide custom date window that always brackets "now", so these tests do not depend
    // on the dev machine's time zone matching the window's (orders are stamped in the
    // server's local time, while the range is resolved in UTC with Singapore day
    // boundaries; a narrow live range can exclude an order created late in the local day).
    private static final String RANGE =
            "from=" + java.time.LocalDate.now().minusMonths(6) + "&to=" + java.time.LocalDate.now().plusMonths(1);

    @Test
    void ordersList_isPagedNewestFirstWithTotals() throws Exception {
        String admin = loginAndGetToken("admin@manyorder.app", SEED_DEMO_PASSWORD);
        String owner = registerAndGetToken("ord-list-owner@test.com", "MERCHANT", null);
        long storeId = createStore(owner, "Zpagingshopuniq", "zpagingshopuniq");
        long first = createManualOrder(owner, storeId, "Meiuniqcust", "91112222");
        createManualOrder(owner, storeId, "Samuniqcust", "92223333");
        long third = createManualOrder(owner, storeId, "Leeuniqcust", "93334444");

        // Scope to this store by name so seed orders do not affect the counts.
        JsonNode p1 = json(getWithToken("/admin/orders/search?" + RANGE + "&q=zpagingshopuniq&size=2&page=1", admin, 200));
        assertEquals(3, p1.get("totalElements").asLong());
        assertEquals(2, p1.get("totalPages").asInt());
        assertEquals(1, p1.get("page").asInt());
        assertEquals(2, p1.get("content").size());
        // Newest first: the last-created order leads, the first-created is not on page one.
        assertEquals(third, p1.get("content").get(0).get("id").asLong());
        // Rows carry shop, amount, currency and status, but no customer name.
        JsonNode row = p1.get("content").get(0);
        assertEquals("Zpagingshopuniq", row.get("shopName").asText());
        assertTrue(row.has("amount") && row.has("currency") && row.has("status"));
        assertFalse(p1.toString().contains("uniqcust"));

        JsonNode p2 = json(getWithToken("/admin/orders/search?" + RANGE + "&q=zpagingshopuniq&size=2&page=2", admin, 200));
        assertEquals(1, p2.get("content").size());
        assertEquals(first, p2.get("content").get(0).get("id").asLong());
    }

    @Test
    void ordersList_searchesByShopNameAndOrderNumberAndFiltersStatus() throws Exception {
        String admin = loginAndGetToken("admin@manyorder.app", SEED_DEMO_PASSWORD);
        String owner = registerAndGetToken("ord-search-owner@test.com", "MERCHANT", null);
        long aStore = createStore(owner, "Searchablebakeryuniq", "searchablebakeryuniq");
        long bStore = createStore(owner, "Otherdineruniq", "otherdineruniq");
        long bakeryOrder = createManualOrder(owner, aStore, "Meiuniqcust", "91112222");
        createManualOrder(owner, bStore, "Samuniqcust", "92223333");

        // By shop name.
        JsonNode byName = json(getWithToken("/admin/orders/search?" + RANGE + "&q=searchablebakeryuniq", admin, 200));
        assertEquals(1, byName.get("totalElements").asLong());
        assertEquals("Searchablebakeryuniq", byName.get("content").get(0).get("shopName").asText());

        // By exact order number (plain digits match the order id).
        JsonNode byNumber = json(getWithToken("/admin/orders/search?" + RANGE + "&q=" + bakeryOrder, admin, 200));
        assertEquals(1, byNumber.get("totalElements").asLong());
        assertEquals(bakeryOrder, byNumber.get("content").get(0).get("id").asLong());

        // Status filter, scoped to this store: move the order to CONFIRMED, then filter.
        patchStatus(owner, aStore, bakeryOrder, "CONFIRMED", 200);
        JsonNode confirmed = json(getWithToken("/admin/orders/search?" + RANGE + "&q=searchablebakeryuniq&status=CONFIRMED", admin, 200));
        assertEquals(1, confirmed.get("totalElements").asLong());
        assertEquals("CONFIRMED", confirmed.get("content").get(0).get("status").asText());
        // A different status excludes it.
        JsonNode pending = json(getWithToken("/admin/orders/search?" + RANGE + "&q=searchablebakeryuniq&status=PENDING", admin, 200));
        assertEquals(0, pending.get("totalElements").asLong());
    }

    @Test
    void ordersList_returnsPerStatusCountsAndFiltersBySeveralStatusesAtOnce() throws Exception {
        String admin = loginAndGetToken("admin@manyorder.app", SEED_DEMO_PASSWORD);
        String owner = registerAndGetToken("ord-facet-owner@test.com", "MERCHANT", null);
        long storeId = createStore(owner, "Zstatusfacetuniq", "zstatusfacetuniq");
        long a = createManualOrder(owner, storeId, "Meiuniqcust", "91112222");
        createManualOrder(owner, storeId, "Samuniqcust", "92223333"); // stays PENDING
        patchStatus(owner, storeId, a, "CONFIRMED", 200);

        // The per-status counts, scoped to this store, carry every status with one PENDING
        // and one CONFIRMED and zero for the rest — regardless of any status selection.
        JsonNode facet = json(getWithToken("/admin/orders/search?" + RANGE + "&q=zstatusfacetuniq", admin, 200));
        JsonNode counts = facet.get("statusCounts");
        assertEquals(1, counts.get("PENDING").asLong());
        assertEquals(1, counts.get("CONFIRMED").asLong());
        assertEquals(0, counts.get("COMPLETED").asLong());

        // Several statuses can be selected together (comma-separated): both orders come back.
        JsonNode both = json(getWithToken("/admin/orders/search?" + RANGE + "&q=zstatusfacetuniq&status=PENDING,CONFIRMED", admin, 200));
        assertEquals(2, both.get("totalElements").asLong());

        // A single status still narrows to just that one.
        JsonNode onlyPending = json(getWithToken("/admin/orders/search?" + RANGE + "&q=zstatusfacetuniq&status=PENDING", admin, 200));
        assertEquals(1, onlyPending.get("totalElements").asLong());
        assertEquals("PENDING", onlyPending.get("content").get(0).get("status").asText());
    }

    @Test
    void customersList_isPagedShopLevelAndSearchable_withNoPersonalData() throws Exception {
        String admin = loginAndGetToken("admin@manyorder.app", SEED_DEMO_PASSWORD);
        String owner = registerAndGetToken("cust-list-owner@test.com", "MERCHANT", null);
        long storeId = createStore(owner, "Custcafeuniq", "custcafeuniq");
        createManualOrder(owner, storeId, "Meisecretuniq", "98887777");

        JsonNode byName = json(getWithToken("/admin/customers/search?q=custcafeuniq", admin, 200));
        assertEquals(1, byName.get("totalElements").asLong());
        JsonNode row = byName.get("content").get(0);
        assertEquals("Custcafeuniq", row.get("shopName").asText());
        assertTrue(row.has("customerCount"));
        // Shop-level only: never a customer's name or phone.
        assertFalse(byName.toString().contains("Meisecretuniq"));
        assertFalse(byName.toString().contains("98887777"));
    }

    @Test
    void lists_areAdminOnly() throws Exception {
        String merchant = registerAndGetToken("ord-list-nonadmin@test.com", "MERCHANT", null);
        getWithToken("/admin/orders/search?range=30d", merchant, 403);
        getWithToken("/admin/customers/search", merchant, 403);
    }
}
