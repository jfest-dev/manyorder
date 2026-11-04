package com.manyorder.api.domain.whatsapprequest;

import java.util.List;

/** One requested line: a product in the store, a quantity, and any modifier options.
 *  Prices are never sent by the client; the server re-prices from the product. */
public class WhatsappRequestItem {
    private Long productId;
    private Integer quantity;
    private List<Long> modifierOptionIds;

    public Long getProductId() { return productId; }
    public void setProductId(Long productId) { this.productId = productId; }
    public Integer getQuantity() { return quantity; }
    public void setQuantity(Integer quantity) { this.quantity = quantity; }
    public List<Long> getModifierOptionIds() { return modifierOptionIds; }
    public void setModifierOptionIds(List<Long> modifierOptionIds) { this.modifierOptionIds = modifierOptionIds; }
}
