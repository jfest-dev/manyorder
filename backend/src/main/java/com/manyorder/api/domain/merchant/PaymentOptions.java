package com.manyorder.api.domain.merchant;

import java.util.ArrayList;
import java.util.List;

/**
 * Single source of truth for the payment option labels a store can offer, keyed
 * by the store's display currency. Labels only, no payment integration: the
 * saved order keeps the plain text name.
 *
 * <p>A store may enable a subset per fulfilment type (pickup, delivery), stored
 * as a comma separated list on {@link Merchant}. A null or empty stored list
 * means every option of the currency is on, so existing stores behave as before.
 */
public final class PaymentOptions {

    private PaymentOptions() {}

    public static final List<String> SGD = List.of("PayNow", "Cash", "Bank Transfer");
    public static final List<String> IDR = List.of("QRIS", "Bank Transfer", "E-wallet", "Cash");

    /** The full option set for a store currency (SGD is the default). */
    public static List<String> forCurrency(String currency) {
        return "IDR".equalsIgnoreCase(currency) ? IDR : SGD;
    }

    /** Parse a stored comma separated list into trimmed names, dropping blanks. */
    public static List<String> parse(String stored) {
        List<String> out = new ArrayList<>();
        if (stored == null) return out;
        for (String part : stored.split(",")) {
            String trimmed = part.trim();
            if (!trimmed.isEmpty()) out.add(trimmed);
        }
        return out;
    }

    /** Join names into a comma separated string, or null when the list is empty. */
    public static String join(List<String> names) {
        if (names == null || names.isEmpty()) return null;
        return String.join(",", names);
    }

    /**
     * The effective list a customer can pick from: the stored enabled list
     * intersected with the currency set, in currency order and canonical casing.
     * A null or empty stored list means all options are on. If the intersection
     * comes out empty (e.g. after a currency change), fall back to the full
     * currency set so checkout is never left with nothing.
     */
    public static List<String> effective(String stored, String currency) {
        List<String> all = forCurrency(currency);
        List<String> enabled = parse(stored);
        if (enabled.isEmpty()) return all;
        List<String> out = new ArrayList<>();
        for (String name : all) {
            if (containsIgnoreCase(enabled, name)) out.add(name);
        }
        return out.isEmpty() ? all : out;
    }

    /** Case-insensitive membership test. */
    public static boolean containsIgnoreCase(List<String> list, String value) {
        if (value == null) return false;
        for (String s : list) {
            if (s.equalsIgnoreCase(value)) return true;
        }
        return false;
    }

    /** The currency's canonical label for a name (matched case-insensitively), or null if unknown. */
    public static String canonical(String name, String currency) {
        for (String s : forCurrency(currency)) {
            if (s.equalsIgnoreCase(name)) return s;
        }
        return null;
    }
}
