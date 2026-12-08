package com.manyorder.api;

import org.junit.jupiter.api.Test;

import com.fasterxml.jackson.databind.JsonNode;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Admin Merchants search: filter, sort and paging, with totals for the pager. */
class AdminMerchantSearchIntegrationTest extends IntegrationTestBase {

    @Test
    void search_filtersBySearchTermStatusAndCurrency_andPages() throws Exception {
        String admin = loginAndGetToken("admin@manyorder.app", SEED_DEMO_PASSWORD);
        String ownerA = registerAndGetToken("search-a@test.com", "MERCHANT", null);
        long storeA = createStore(ownerA, "Kiri Coffee", "kiri-coffee-search");
        String ownerB = registerAndGetToken("search-b@test.com", "MERCHANT", null);
        createStore(ownerB, "Momo Bakery", "momo-bakery-search");

        // Search matches the one store by slug (and never the other).
        JsonNode byName = json(getWithToken("/admin/merchants/search?q=kiri-coffee", admin, 200));
        assertEquals(1, byName.get("totalElements").asLong());
        assertEquals(1, byName.get("totalPages").asInt());
        assertEquals(1, byName.get("page").asInt());
        assertEquals("kiri-coffee-search", byName.get("content").get(0).get("slug").asText());

        // Search by owner email also matches.
        JsonNode byOwner = json(getWithToken("/admin/merchants/search?q=search-b@test.com", admin, 200));
        assertEquals(1, byOwner.get("totalElements").asLong());
        assertEquals("momo-bakery-search", byOwner.get("content").get(0).get("slug").asText());

        // Suspend store A, then the SUSPENDED filter returns it and the ACTIVE filter does not.
        mockMvc.perform(post("/admin/merchants/" + storeA + "/suspend")
                .header("Authorization", "Bearer " + admin)
                .contentType(org.springframework.http.MediaType.APPLICATION_JSON)
                .content("{\"reason\":\"Test suspension\"}")).andExpect(status().isNoContent());

        JsonNode suspended = json(getWithToken("/admin/merchants/search?q=search&status=SUSPENDED", admin, 200));
        assertEquals(1, suspended.get("totalElements").asLong());
        assertEquals("kiri-coffee-search", suspended.get("content").get(0).get("slug").asText());

        JsonNode active = json(getWithToken("/admin/merchants/search?q=search&status=ACTIVE", admin, 200));
        for (JsonNode n : active.get("content")) {
            assertTrue(!"kiri-coffee-search".equals(n.get("slug").asText()), "suspended store excluded from ACTIVE");
        }

        // Paging: size=1 over our two search-tagged stores yields 2 pages, 1 row each.
        JsonNode page1 = json(getWithToken("/admin/merchants/search?q=search&size=1&page=1", admin, 200));
        assertEquals(2, page1.get("totalElements").asLong());
        assertEquals(2, page1.get("totalPages").asInt());
        assertEquals(1, page1.get("content").size());

        JsonNode page2 = json(getWithToken("/admin/merchants/search?q=search&size=1&page=2", admin, 200));
        assertEquals(2, page2.get("page").asInt());
        assertEquals(1, page2.get("content").size());
        assertTrue(!page1.get("content").get(0).get("slug").asText()
                .equals(page2.get("content").get(0).get("slug").asText()), "page 2 shows a different store");
    }

    @Test
    void search_isForbiddenForNonAdmin() throws Exception {
        String merchant = registerAndGetToken("search-nonadmin@test.com", "MERCHANT", null);
        getWithToken("/admin/merchants/search?q=x", merchant, 403);
    }

    @Test
    void businessTypes_listsDistinctValues_adminOnly() throws Exception {
        String admin = loginAndGetToken("admin@manyorder.app", SEED_DEMO_PASSWORD);
        String owner = registerAndGetToken("bt-owner@test.com", "MERCHANT", null);
        // Create a store carrying a specific business type.
        mockMvc.perform(post("/merchant/stores").header("Authorization", "Bearer " + owner)
                .contentType(org.springframework.http.MediaType.APPLICATION_JSON)
                .content("{\"storeName\":\"BT Store\",\"slug\":\"bt-store\",\"businessType\":\"electronics\"}"))
                .andExpect(status().isCreated());

        JsonNode types = json(getWithToken("/admin/merchants/business-types", admin, 200));
        assertTrue(types.isArray());
        boolean found = false;
        for (JsonNode t : types) if ("electronics".equals(t.asText())) found = true;
        assertTrue(found, "distinct list includes the created store's business type");

        // Merchant token is forbidden.
        getWithToken("/admin/merchants/business-types", owner, 403);
    }

    @Test
    void businessTypes_collapseSavedLabelIntoItsCode_andFilterMatchesBoth() throws Exception {
        String admin = loginAndGetToken("admin@manyorder.app", SEED_DEMO_PASSWORD);
        createStoreWithType("bt4-a@test.com", "BT4 Code", "bt4-food-code", "food");
        createStoreWithType("bt4-b@test.com", "BT4 Label", "bt4-food-label", "Food & Beverage");
        createStoreWithType("bt4-c@test.com", "BT4 Retail", "bt4-retail", "Retail");

        // The distinct list collapses the label into the code (no "Food & Beverage" entry)
        // and keeps a genuine legacy value as its own entry.
        JsonNode types = json(getWithToken("/admin/merchants/business-types", admin, 200));
        int food = 0; boolean label = false, retail = false;
        for (JsonNode t : types) {
            if ("food".equals(t.asText())) food++;
            if ("Food & Beverage".equals(t.asText())) label = true;
            if ("Retail".equals(t.asText())) retail = true;
        }
        assertEquals(1, food, "the code appears once");
        assertTrue(!label, "the label is collapsed into the code, not a second entry");
        assertTrue(retail, "a genuine legacy value stays");

        // Filtering by the code matches both the code store and the label store.
        JsonNode byFood = json(getWithToken("/admin/merchants/search?q=bt4-food&businessType=food", admin, 200));
        assertEquals(2, byFood.get("totalElements").asLong());
    }

    private void createStoreWithType(String ownerEmail, String name, String slug, String businessType) throws Exception {
        String owner = registerAndGetToken(ownerEmail, "MERCHANT", null);
        mockMvc.perform(post("/merchant/stores").header("Authorization", "Bearer " + owner)
                .contentType(org.springframework.http.MediaType.APPLICATION_JSON)
                .content("{\"storeName\":\"" + name + "\",\"slug\":\"" + slug
                        + "\",\"businessType\":\"" + businessType + "\"}"))
                .andExpect(status().isCreated());
    }
}
