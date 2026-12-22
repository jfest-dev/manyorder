package com.manyorder.api;

import java.time.LocalDateTime;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

import com.manyorder.api.domain.merchant.Merchant;
import com.manyorder.api.domain.merchant.MerchantRepository;
import com.manyorder.api.domain.realtime.StoreStreamService;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doThrow;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The public store-changed stream endpoint. It needs no auth, opens an async stream
 * for a live store, returns 404 for an unknown, archived or suspended store, and
 * maps a cap refusal to 429 (per IP) or 503 (global). The registry behaviour (fan
 * out, caps, eviction, coalescing) is covered by StoreStreamServiceTest.
 */
class PublicStoreStreamIntegrationTest extends IntegrationTestBase {

    @Autowired private MerchantRepository merchantRepository;
    @MockitoSpyBean private StoreStreamService storeStreamService;

    @Test
    void opensAnAsyncStreamForALiveStoreWithoutAToken() throws Exception {
        String token = registerAndGetToken("stream-open-shop@test.com", "MERCHANT", null);
        createStore(token, "Open Shop", "open-shop-stream");

        // No Authorization header: the endpoint is public and the stream is held open.
        mockMvc.perform(get("/public/stores/open-shop-stream/stream"))
                .andExpect(request().asyncStarted());
    }

    @Test
    void resolvesTheSlugCaseInsensitively() throws Exception {
        String token = registerAndGetToken("stream-case-shop@test.com", "MERCHANT", null);
        createStore(token, "Case Shop", "case-shop-stream");

        mockMvc.perform(get("/public/stores/CASE-SHOP-STREAM/stream"))
                .andExpect(request().asyncStarted());
    }

    @Test
    void unknownSlugReturnsNotFound() throws Exception {
        mockMvc.perform(get("/public/stores/no-such-shop-stream/stream"))
                .andExpect(status().isNotFound());
    }

    @Test
    void archivedStoreReturnsNotFound() throws Exception {
        String token = registerAndGetToken("stream-archived-shop@test.com", "MERCHANT", null);
        long storeId = createStore(token, "Archived Shop", "archived-shop-stream");
        Merchant merchant = merchantRepository.findById(storeId).orElseThrow();
        merchant.setArchivedAt(LocalDateTime.now());
        merchantRepository.save(merchant);

        mockMvc.perform(get("/public/stores/archived-shop-stream/stream"))
                .andExpect(status().isNotFound());
    }

    @Test
    void suspendedStoreReturnsNotFound() throws Exception {
        String token = registerAndGetToken("stream-suspended-shop@test.com", "MERCHANT", null);
        long storeId = createStore(token, "Suspended Shop", "suspended-shop-stream");
        Merchant merchant = merchantRepository.findById(storeId).orElseThrow();
        merchant.setSuspendedAt(LocalDateTime.now());
        merchantRepository.save(merchant);

        mockMvc.perform(get("/public/stores/suspended-shop-stream/stream"))
                .andExpect(status().isNotFound());
    }

    @Test
    void perIpCapRefusalMapsToTooManyRequests() throws Exception {
        String token = registerAndGetToken("stream-ipcap-shop@test.com", "MERCHANT", null);
        createStore(token, "Ip Cap Shop", "ip-cap-shop-stream");
        doThrow(new StoreStreamService.StreamLimitExceededException(false))
                .when(storeStreamService).open(anyLong(), any());

        mockMvc.perform(get("/public/stores/ip-cap-shop-stream/stream"))
                .andExpect(status().isTooManyRequests());
    }

    @Test
    void globalCeilingRefusalMapsToServiceUnavailable() throws Exception {
        String token = registerAndGetToken("stream-globalcap-shop@test.com", "MERCHANT", null);
        createStore(token, "Global Cap Shop", "global-cap-shop-stream");
        doThrow(new StoreStreamService.StreamLimitExceededException(true))
                .when(storeStreamService).open(anyLong(), any());

        mockMvc.perform(get("/public/stores/global-cap-shop-stream/stream"))
                .andExpect(status().isServiceUnavailable());
    }
}
