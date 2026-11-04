package com.manyorder.api.domain.whatsapprequest;

import java.math.BigDecimal;
import java.util.List;

/**
 * Result of the read-only pre-check. {@code ok} is true when the request could be
 * placed right now; {@code reasons} lists every plain-words blocker (empty when ok),
 * and {@code total} is the estimate in {@code currency}.
 */
public record WhatsappPrecheckResponse(boolean ok, List<String> reasons, BigDecimal total, String currency) {}
