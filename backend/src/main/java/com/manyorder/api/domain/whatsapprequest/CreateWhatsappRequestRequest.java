package com.manyorder.api.domain.whatsapprequest;

import java.util.List;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * The background save fired from the storefront when the customer taps "Order on
 * WhatsApp". It carries the client-generated {@code refCode} so the save is idempotent,
 * and requires a phone number (the whole point is the seller can follow up).
 */
public class CreateWhatsappRequestRequest {

    @NotBlank
    @Size(max = 32)
    private String refCode;

    @NotBlank
    @Size(max = 120)
    private String customerName;

    @NotBlank
    @Size(max = 40)
    private String customerPhone;

    /** PICKUP or DELIVERY. */
    @NotBlank
    private String fulfilmentMethod;

    @Size(max = 500)
    private String deliveryAddress;

    @Size(max = 1000)
    private String notes;

    /** Free-text requested date/time, kept with the request for the seller to read. */
    @Size(max = 120)
    private String requestedTime;

    @NotEmpty
    private List<WhatsappRequestItem> items;

    public String getRefCode() { return refCode; }
    public void setRefCode(String refCode) { this.refCode = refCode; }
    public String getCustomerName() { return customerName; }
    public void setCustomerName(String customerName) { this.customerName = customerName; }
    public String getCustomerPhone() { return customerPhone; }
    public void setCustomerPhone(String customerPhone) { this.customerPhone = customerPhone; }
    public String getFulfilmentMethod() { return fulfilmentMethod; }
    public void setFulfilmentMethod(String fulfilmentMethod) { this.fulfilmentMethod = fulfilmentMethod; }
    public String getDeliveryAddress() { return deliveryAddress; }
    public void setDeliveryAddress(String deliveryAddress) { this.deliveryAddress = deliveryAddress; }
    public String getNotes() { return notes; }
    public void setNotes(String notes) { this.notes = notes; }
    public String getRequestedTime() { return requestedTime; }
    public void setRequestedTime(String requestedTime) { this.requestedTime = requestedTime; }
    public List<WhatsappRequestItem> getItems() { return items; }
    public void setItems(List<WhatsappRequestItem> items) { this.items = items; }
}
