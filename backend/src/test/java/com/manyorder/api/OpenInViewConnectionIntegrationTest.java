package com.manyorder.api;

import java.util.List;
import java.util.Map;

import javax.sql.DataSource;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import com.fasterxml.jackson.databind.JsonNode;
import com.zaxxer.hikari.HikariDataSource;
import com.zaxxer.hikari.HikariPoolMXBean;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Regression tests for running with spring.jpa.open-in-view off.
 *
 * <p>With open-in-view off the request bound session closes before the response is
 * written, so any mapping that reads a lazy association must do so inside its own
 * transaction. These two tests guard the pair of behaviours that drove the change:
 * a lazy read endpoint still works, and the long lived order stream holds no
 * database connection while it is open.
 */
class OpenInViewConnectionIntegrationTest extends IntegrationTestBase {

    @Autowired private DataSource dataSource;

    private long createProductWithSizeOption(String token, long storeId) throws Exception {
        MvcResult r = mockMvc.perform(post("/merchant/stores/" + storeId + "/products")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "name", "Latte", "price", 5.0, "stock", 100,
                                "modifierGroups", List.of(Map.of(
                                        "name", "Size", "minSelect", 1, "maxSelect", 1,
                                        "options", List.of(Map.of("name", "Large", "priceDelta", 1.0))))))))
                .andExpect(status().isCreated()).andReturn();
        return json(r).get("id").asLong();
    }

    private long sizeOptionId(String token, long storeId, long productId) throws Exception {
        MvcResult r = mockMvc.perform(get("/merchant/stores/" + storeId + "/products/" + productId)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk()).andReturn();
        return json(r).get("modifierGroups").get(0).get("options").get(0).get("id").asLong();
    }

    @Test
    void publicOrderTracking_readsModifiersAndStoreSlug_withOpenInViewOff() throws Exception {
        String token = registerAndGetToken("osiv-track@test.com", "MERCHANT", null);
        long storeId = createStore(token, "Osiv Track Store", "osiv-track-store");
        long productId = createProductWithSizeOption(token, storeId);
        long optionId = sizeOptionId(token, storeId, productId);

        MvcResult checkout = mockMvc.perform(post("/public/checkout")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "merchantId", storeId,
                                "customerName", "Guest",
                                "customerPhone", "+6588881234",
                                "fulfilmentMethod", "PICKUP",
                                "items", List.of(Map.of(
                                        "productId", productId, "quantity", 1,
                                        "modifierOptionIds", List.of(optionId)))))))
                .andExpect(status().isCreated()).andReturn();
        String trackingToken = json(checkout).get("trackingToken").asText();

        // The tracking response reads the order's lazy modifiers and the store (slug)
        // while mapping. With open-in-view off this only works because the controller
        // method runs in a read-only transaction.
        MvcResult tracked = mockMvc.perform(post("/public/orders/track")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("token", trackingToken))))
                .andExpect(status().isOk()).andReturn();

        JsonNode body = json(tracked);
        assertThat(body.get("storeSlug").asText()).isEqualTo("osiv-track-store");
        JsonNode firstItem = body.get("orders").get(0).get("items").get(0);
        assertThat(firstItem.get("modifiers").get(0).get("optionName").asText()).isEqualTo("Large");
    }

    @Test
    void orderStream_leasesNoDatabaseConnection_whileOpen() throws Exception {
        String token = registerAndGetToken("osiv-stream@test.com", "MERCHANT", null);
        createStore(token, "Osiv Stream Store", "osiv-stream-store");

        HikariPoolMXBean pool = dataSource.unwrap(HikariDataSource.class).getHikariPoolMXBean();
        int baseline = awaitActiveConnections(pool, 0);

        // Opening the stream resolves the owner's store ids (one short query) and then
        // holds the request open. With open-in-view off the query's connection is released
        // as soon as it commits, so the open stream leaves nothing leased. With open-in-view
        // on the request bound connection would stay active for the whole stream and this
        // would never fall back to the baseline.
        mockMvc.perform(get("/merchant/orders/stream").header("Authorization", "Bearer " + token))
                .andExpect(request().asyncStarted());

        assertThat(awaitActiveConnections(pool, baseline)).isEqualTo(baseline);
    }

    /** Poll until active connections settle to the target (the resolve query's connection
     *  is returned a moment after the request thread finishes), or fail after a short wait. */
    private int awaitActiveConnections(HikariPoolMXBean pool, int target) throws InterruptedException {
        for (int i = 0; i < 50; i++) {
            if (pool.getActiveConnections() == target) return target;
            Thread.sleep(100);
        }
        return pool.getActiveConnections();
    }
}
