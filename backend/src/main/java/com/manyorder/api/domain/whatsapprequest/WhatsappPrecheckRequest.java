package com.manyorder.api.domain.whatsapprequest;

import java.util.List;

import jakarta.validation.constraints.NotNull;

/** Read-only pre-check the storefront runs (debounced) before showing/enabling the
 *  WhatsApp button. It reserves nothing and never creates anything. */
public class WhatsappPrecheckRequest {
    @NotNull
    private Long merchantId;
    private String fulfilmentMethod;
    private List<WhatsappRequestItem> items;

    public Long getMerchantId() { return merchantId; }
    public void setMerchantId(Long merchantId) { this.merchantId = merchantId; }
    public String getFulfilmentMethod() { return fulfilmentMethod; }
    public void setFulfilmentMethod(String fulfilmentMethod) { this.fulfilmentMethod = fulfilmentMethod; }
    public List<WhatsappRequestItem> getItems() { return items; }
    public void setItems(List<WhatsappRequestItem> items) { this.items = items; }
}
