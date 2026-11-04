package com.manyorder.api.domain.whatsapprequest;

import java.math.BigDecimal;
import java.time.LocalDateTime;

import com.manyorder.api.domain.merchant.Merchant;
import com.manyorder.api.domain.order.OrderType;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

/**
 * A lead the customer sent to a store over WhatsApp. It is NOT an order: it holds a
 * snapshot of what the customer asked for so the seller can follow up and, if they
 * want, turn it into a real order. It never touches stock, sales, analytics or the
 * customer list until the seller converts it.
 *
 * <p>Idempotent per store by {@code refCode}: the storefront generates a short readable
 * code and sends it with the (possibly retried) background save, so a save that runs
 * twice stores one row.
 */
@Entity
@Table(name = "whatsapp_requests",
        uniqueConstraints = @UniqueConstraint(columnNames = {"merchant_id", "ref_code"}))
public class WhatsappRequest {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(optional = false, fetch = FetchType.LAZY)
    @JoinColumn(name = "merchant_id", nullable = false)
    private Merchant merchant;

    /** Short readable code shown to the customer in the message, e.g. KB-4821. Unique
     *  per store so the background save is idempotent. */
    @Column(name = "ref_code", nullable = false)
    private String refCode;

    @Column(name = "customer_name", nullable = false)
    private String customerName;

    @Column(name = "customer_phone", nullable = false)
    private String customerPhone;

    @Enumerated(EnumType.STRING)
    @Column(name = "order_type", nullable = false)
    private OrderType orderType;

    /** Delivery address; null for pickup or when not given. */
    @Column(name = "address")
    private String address;

    @Column(name = "notes")
    private String notes;

    /** Human-readable snapshot of the requested items (one line per item), so the row
     *  stands alone even if a product later changes or is deleted. */
    @Column(name = "items_snapshot", nullable = false, length = 4000)
    private String itemsSnapshot;

    /** Structured items as JSON ([{productId, quantity, modifierOptionIds}]), so the
     *  seller's "Make order" can pre-fill real product lines. Current prices/validity
     *  are re-checked at conversion, not taken from here. */
    @Column(name = "items_json", nullable = false, length = 4000)
    private String itemsJson;

    /** Estimate total at the time of the request, in the store currency. */
    @Column(name = "total", nullable = false, precision = 12, scale = 2)
    private BigDecimal total;

    @Column(name = "currency", nullable = false)
    private String currency;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false)
    private WhatsappRequestStatus status = WhatsappRequestStatus.NEW;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    /** When an untouched request is considered stale; the sweep removes it after this. */
    @Column(name = "expires_at", nullable = false)
    private LocalDateTime expiresAt;

    /** The order created when the seller converted this request; null until then. */
    @Column(name = "converted_order_id")
    private Long convertedOrderId;

    protected WhatsappRequest() {}

    public WhatsappRequest(Merchant merchant, String refCode, String customerName, String customerPhone,
                           OrderType orderType, String address, String notes, String itemsSnapshot, String itemsJson,
                           BigDecimal total, String currency, LocalDateTime createdAt, LocalDateTime expiresAt) {
        this.merchant = merchant;
        this.refCode = refCode;
        this.customerName = customerName;
        this.customerPhone = customerPhone;
        this.orderType = orderType;
        this.address = address;
        this.notes = notes;
        this.itemsSnapshot = itemsSnapshot;
        this.itemsJson = itemsJson;
        this.total = total;
        this.currency = currency;
        this.createdAt = createdAt;
        this.expiresAt = expiresAt;
    }

    public Long getId() { return id; }
    public Merchant getMerchant() { return merchant; }
    public String getRefCode() { return refCode; }
    public String getCustomerName() { return customerName; }
    public String getCustomerPhone() { return customerPhone; }
    public OrderType getOrderType() { return orderType; }
    public String getAddress() { return address; }
    public String getNotes() { return notes; }
    public String getItemsSnapshot() { return itemsSnapshot; }
    public String getItemsJson() { return itemsJson; }
    public BigDecimal getTotal() { return total; }
    public String getCurrency() { return currency; }
    public WhatsappRequestStatus getStatus() { return status; }
    public void setStatus(WhatsappRequestStatus status) { this.status = status; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public LocalDateTime getExpiresAt() { return expiresAt; }
    public Long getConvertedOrderId() { return convertedOrderId; }
    public void setConvertedOrderId(Long convertedOrderId) { this.convertedOrderId = convertedOrderId; }
}
