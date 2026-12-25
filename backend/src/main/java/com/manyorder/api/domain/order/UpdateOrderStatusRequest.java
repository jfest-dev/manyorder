package com.manyorder.api.domain.order;

import jakarta.validation.constraints.NotNull;

public class UpdateOrderStatusRequest {

    @NotNull
    private OrderStatus status;

    /** When cancelling a paid order, also mark it refunded in the same request. Ignored
     *  unless the order is paid. Default false. */
    private boolean refund = false;

    /** When finishing an unpaid order (completed or delivered), also mark it paid in the
     *  same request. Ignored once the order is already paid. Default false. */
    private boolean markPaid = false;

    public UpdateOrderStatusRequest() {}

    public OrderStatus getStatus() { return status; }
    public void setStatus(OrderStatus status) { this.status = status; }

    public boolean isRefund() { return refund; }
    public void setRefund(boolean refund) { this.refund = refund; }

    public boolean isMarkPaid() { return markPaid; }
    public void setMarkPaid(boolean markPaid) { this.markPaid = markPaid; }
}
