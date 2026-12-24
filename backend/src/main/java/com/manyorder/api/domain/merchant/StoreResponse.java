package com.manyorder.api.domain.merchant;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

public class StoreResponse {

    private Long id;
    private String name;
    private String slug;
    private String email;
    private String phone;
    private String businessType;
    private String currency;
    private String themeColor;
    private String logoUrl;
    private String storeDescription;
    private String operatingHours;
    private String paymentInstruction;
    private BigDecimal deliveryFee;
    private BigDecimal freeDeliveryThreshold;
    private String deliveryToBeConfirmedMessage;
    private String fulfilmentMode;
    private boolean whatsappVerified;
    private boolean emailVerified;
    private String streetAddress;
    private String city;
    private String postalCode;
    private boolean notifyNewOrderEmail;
    private boolean notifyLowStockEmail;
    private boolean notifyNewOrderWhatsapp;
    private boolean notifyUrgentWhatsapp;
    private boolean itemNotesEnabled;
    private String checkoutMode;
    private boolean showAddressInPreview;
    private boolean suspended;
    /** Stored enabled payment options (empty = all on). The grid shows a switch on
     *  when the list is empty or contains the option. */
    private List<String> pickupPaymentOptions;
    private List<String> deliveryPaymentOptions;
    /** Every payment option available for this store's currency. */
    private List<String> paymentOptionsForCurrency;
    private LocalDateTime createdAt;

    public StoreResponse(Merchant m) {
        this.id = m.getId();
        this.name = m.getName();
        this.slug = m.getSlug();
        this.email = m.getEmail();
        this.phone = m.getPhoneNumber();
        this.businessType = m.getBusinessType();
        this.currency = m.getCurrency();
        this.themeColor = m.getThemeColor();
        this.logoUrl = m.getLogoUrl();
        this.storeDescription = m.getStoreDescription();
        this.operatingHours = m.getOperatingHours();
        this.paymentInstruction = m.getPaymentInstruction();
        this.deliveryFee = m.getDeliveryFee();
        this.freeDeliveryThreshold = m.getFreeDeliveryThreshold();
        this.deliveryToBeConfirmedMessage = m.getDeliveryToBeConfirmedMessage();
        this.fulfilmentMode = m.getFulfilmentMode();
        this.whatsappVerified = m.isWhatsappVerified();
        this.emailVerified = com.manyorder.api.domain.storeemailverification.StoreEmail.isVerified(m);
        this.streetAddress = m.getStreetAddress();
        this.city = m.getCity();
        this.postalCode = m.getPostalCode();
        this.notifyNewOrderEmail = m.isNotifyNewOrderEmail();
        this.notifyLowStockEmail = m.isNotifyLowStockEmail();
        this.notifyNewOrderWhatsapp = m.isNotifyNewOrderWhatsapp();
        this.notifyUrgentWhatsapp = m.isNotifyUrgentWhatsapp();
        this.itemNotesEnabled = m.isItemNotesEnabled();
        this.checkoutMode = (m.getCheckoutMode() == null ? CheckoutMode.APP_ONLY : m.getCheckoutMode()).name();
        this.showAddressInPreview = m.isAddressShownInPreview();
        this.suspended = m.isSuspended();
        this.pickupPaymentOptions = PaymentOptions.parse(m.getPickupPaymentOptions());
        this.deliveryPaymentOptions = PaymentOptions.parse(m.getDeliveryPaymentOptions());
        this.paymentOptionsForCurrency = PaymentOptions.forCurrency(m.getCurrency());
        this.createdAt = m.getCreatedAt();
    }

    public Long getId() { return id; }
    public String getName() { return name; }
    public String getSlug() { return slug; }
    public String getEmail() { return email; }
    public String getPhone() { return phone; }
    public String getBusinessType() { return businessType; }
    public String getCurrency() { return currency; }
    public String getThemeColor() { return themeColor; }
    public String getLogoUrl() { return logoUrl; }
    public String getStoreDescription() { return storeDescription; }
    public String getOperatingHours() { return operatingHours; }
    public String getPaymentInstruction() { return paymentInstruction; }
    public BigDecimal getDeliveryFee() { return deliveryFee; }
    public BigDecimal getFreeDeliveryThreshold() { return freeDeliveryThreshold; }
    public String getDeliveryToBeConfirmedMessage() { return deliveryToBeConfirmedMessage; }
    public String getFulfilmentMode() { return fulfilmentMode; }
    public boolean isWhatsappVerified() { return whatsappVerified; }
    public boolean isEmailVerified() { return emailVerified; }
    public boolean isSuspended() { return suspended; }
    public String getStreetAddress() { return streetAddress; }
    public String getCity() { return city; }
    public String getPostalCode() { return postalCode; }
    public boolean isNotifyNewOrderEmail() { return notifyNewOrderEmail; }
    public boolean isNotifyLowStockEmail() { return notifyLowStockEmail; }
    public boolean isItemNotesEnabled() { return itemNotesEnabled; }
    public String getCheckoutMode() { return checkoutMode; }
    public boolean isShowAddressInPreview() { return showAddressInPreview; }
    public boolean isNotifyNewOrderWhatsapp() { return notifyNewOrderWhatsapp; }
    public boolean isNotifyUrgentWhatsapp() { return notifyUrgentWhatsapp; }
    public List<String> getPickupPaymentOptions() { return pickupPaymentOptions; }
    public List<String> getDeliveryPaymentOptions() { return deliveryPaymentOptions; }
    public List<String> getPaymentOptionsForCurrency() { return paymentOptionsForCurrency; }
    public LocalDateTime getCreatedAt() { return createdAt; }
}
