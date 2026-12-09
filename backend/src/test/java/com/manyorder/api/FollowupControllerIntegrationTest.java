package com.manyorder.api;

import org.junit.jupiter.api.Test;

import com.fasterxml.jackson.databind.JsonNode;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** The follow-up queue endpoint is PLATFORM_ADMIN only and returns the counts and rows. */
class FollowupControllerIntegrationTest extends IntegrationTestBase {

    @Test
    void list_returnsCountsAndRowsForAdmin() throws Exception {
        String admin = loginAndGetToken("admin@manyorder.app", SEED_DEMO_PASSWORD);
        JsonNode r = json(getWithToken("/admin/followups?tab=open", admin, 200));
        assertTrue(r.get("stageCounts").has("all"));
        assertTrue(r.get("tabCounts").has("open"));
        assertTrue(r.get("content").isArray());
        assertTrue(r.has("totalElements"));
    }

    @Test
    void list_isForbiddenForNonAdminAndUnauthenticated() throws Exception {
        String merchant = registerAndGetToken("followup-nonadmin@test.com", "MERCHANT", null);
        getWithToken("/admin/followups", merchant, 403);
        mockMvc.perform(get("/admin/followups")).andExpect(status().isUnauthorized());
    }
}
