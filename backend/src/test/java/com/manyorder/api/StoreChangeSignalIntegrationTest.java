package com.manyorder.api;

import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MvcResult;

import com.manyorder.api.domain.merchant.Merchant;
import com.manyorder.api.domain.merchant.MerchantRepository;
import com.manyorder.api.domain.realtime.StoreStreamService;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The central publishing aspect: a successful merchant save fires exactly one
 * store-changed signal, after the data is committed, and a failed save fires none.
 * Which endpoints the aspect covers is asserted exhaustively by
 * StoreChangeCoverageTest; this proves the mechanism end to end on real requests.
 */
class StoreChangeSignalIntegrationTest extends IntegrationTestBase {

    @Autowired private MerchantRepository merchantRepository;
    @MockitoSpyBean private StoreStreamService storeStreamService;

    private long createProduct(String token, long storeId, Map<String, Object> body) throws Exception {
        MvcResult r = mockMvc.perform(post("/merchant/stores/" + storeId + "/products")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isCreated()).andReturn();
        return json(r).get("id").asLong();
    }

    @Test
    void storeUpdate_publishesExactlyOneSignalAfterCommit() throws Exception {
        String token = registerAndGetToken("store-signal@test.com", "MERCHANT", null);
        long storeId = createStore(token, "Signal Store", "signal-store");

        // Capture the committed description at the instant the signal fires. If the
        // signal fired before commit (or not at all) this would not be the new value.
        AtomicReference<String> committedWhenSignalled = new AtomicReference<>();
        doAnswer(invocation -> {
            Long sid = invocation.getArgument(0);
            committedWhenSignalled.set(
                    merchantRepository.findById(sid).map(Merchant::getStoreDescription).orElse(null));
            return invocation.callRealMethod();
        }).when(storeStreamService).publishStoreChanged(anyLong());

        mockMvc.perform(patch("/merchant/stores/" + storeId)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("storeDescription", "LIVE-SIGNAL-123"))))
                .andExpect(status().isOk());

        verify(storeStreamService, times(1)).publishStoreChanged(eq(storeId));
        assertEquals("LIVE-SIGNAL-123", committedWhenSignalled.get(),
                "the change is committed and visible when the signal fires");
    }

    @Test
    void productCreate_publishesExactlyOneSignal() throws Exception {
        String token = registerAndGetToken("product-signal@test.com", "MERCHANT", null);
        long storeId = createStore(token, "Product Signal", "product-signal-store");

        createProduct(token, storeId, Map.of("name", "Latte", "price", 5.0, "stock", 100));

        verify(storeStreamService, times(1)).publishStoreChanged(eq(storeId));
    }

    @Test
    void productDelete_aVoidEndpoint_publishesOneSignal() throws Exception {
        String token = registerAndGetToken("product-delete-signal@test.com", "MERCHANT", null);
        long storeId = createStore(token, "Delete Signal", "delete-signal-store");
        long productId = createProduct(token, storeId, Map.of("name", "Tea", "price", 3.0, "stock", 10));
        clearInvocations(storeStreamService);   // ignore the create's own signal

        mockMvc.perform(delete("/merchant/stores/" + storeId + "/products/" + productId)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isNoContent());

        verify(storeStreamService, times(1)).publishStoreChanged(eq(storeId));
    }

    @Test
    void failedMutatingCall_publishesNothing() throws Exception {
        String token = registerAndGetToken("store-fail-signal@test.com", "MERCHANT", null);
        long storeId = createStore(token, "Fail Signal", "fail-signal-store");

        // An unknown checkout mode throws inside the controller, so the save never
        // happens and @AfterReturning never runs.
        mockMvc.perform(patch("/merchant/stores/" + storeId)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("checkoutMode", "NONSENSE"))))
                .andExpect(status().isBadRequest());

        verify(storeStreamService, never()).publishStoreChanged(anyLong());
    }
}
