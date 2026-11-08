package com.manyorder.api.domain.storefront;

import org.junit.jupiter.api.Test;

import com.manyorder.api.domain.merchant.CheckoutMode;
import com.manyorder.api.domain.merchant.Merchant;
import com.manyorder.api.domain.user.User;
import com.manyorder.api.domain.user.UserRole;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The storefront response's checkout flags are driven only by the store's checkout
 * mode and whether it has a WhatsApp number. There is no global feature switch: a
 * store on App only never shows the WhatsApp option, and a store on Both (with a
 * number) does.
 */
class PublicStoreResponseTest {

    private Merchant store(CheckoutMode mode, String phone) {
        User owner = new User("Owner", "owner@test.com", "x", UserRole.MERCHANT);
        Merchant m = new Merchant(owner, "Kiri Brew", "kiri", "k@test.com", phone);
        m.setCheckoutMode(mode);
        return m;
    }

    @Test
    void appOnly_leavesCheckoutUnchanged_andHidesWhatsapp() {
        PublicStoreResponse r = new PublicStoreResponse(store(CheckoutMode.APP_ONLY, "6591234567"), 0);
        assertThat(r.getCheckoutMode()).isEqualTo("APP_ONLY");
        assertThat(r.isAppCheckoutEnabled()).isTrue();
        assertThat(r.isWhatsappCheckoutEnabled()).isFalse();
    }

    @Test
    void both_withNumber_showsTheWhatsappOption() {
        PublicStoreResponse r = new PublicStoreResponse(store(CheckoutMode.BOTH, "6591234567"), 0);
        assertThat(r.isAppCheckoutEnabled()).isTrue();
        assertThat(r.isWhatsappCheckoutEnabled()).isTrue();
    }

    @Test
    void both_withoutNumber_hidesTheWhatsappOption() {
        assertThat(new PublicStoreResponse(store(CheckoutMode.BOTH, null), 0).isWhatsappCheckoutEnabled()).isFalse();
        assertThat(new PublicStoreResponse(store(CheckoutMode.BOTH, "  "), 0).isWhatsappCheckoutEnabled()).isFalse();
    }

    @Test
    void whatsappOnly_withNumber_showsWhatsappAndDisablesAppCheckout() {
        PublicStoreResponse r = new PublicStoreResponse(store(CheckoutMode.WHATSAPP_ONLY, "6591234567"), 0);
        assertThat(r.isWhatsappCheckoutEnabled()).isTrue();
        assertThat(r.isAppCheckoutEnabled()).isFalse();
    }
}
