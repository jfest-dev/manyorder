package com.manyorder.api;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import com.manyorder.api.domain.admin.MerchantActionMailer;
import com.manyorder.api.domain.user.User;
import com.manyorder.api.domain.user.UserRepository;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Part A(1): the reminder to a person who signed up but has no shop emails only a verified
 *  address, once per 3 days, records an audit row, and never sends without the admin's click. */
class AdminUserReminderIntegrationTest extends IntegrationTestBase {

    @MockitoBean private MerchantActionMailer mailer;
    @Autowired private UserRepository userRepository;

    private static final String BODY = "{\"subject\":\"Open your shop\",\"message\":\"Hi, open your shop on ManyOrder.\"}";

    private long verifiedPerson(String email) throws Exception {
        registerAndGetToken(email, "MERCHANT", null); // a person, no store
        User u = userRepository.findByEmail(email).orElseThrow();
        u.setVerified(true);
        userRepository.save(u);
        return u.getId();
    }

    @Test
    void remind_verified_sendsOnce_andIsRateLimited() throws Exception {
        when(mailer.sendReminderTo(any(), any(), any(), any())).thenReturn(true);
        String admin = loginAndGetToken("admin@manyorder.app", SEED_DEMO_PASSWORD);
        long uid = verifiedPerson("signup-a@test.com");

        verify(mailer, never()).sendReminderTo(any(), any(), any(), any());

        mockMvc.perform(post("/admin/users/" + uid + "/remind-signup")
                        .header("Authorization", "Bearer " + admin).contentType("application/json").content(BODY))
                .andExpect(status().isOk()).andExpect(jsonPath("$.emailSent").value(true));
        verify(mailer, times(1)).sendReminderTo(any(), any(), any(), any());

        // Within the cooldown: rejected, and no second email.
        mockMvc.perform(post("/admin/users/" + uid + "/remind-signup")
                        .header("Authorization", "Bearer " + admin).contentType("application/json").content(BODY))
                .andExpect(status().isTooManyRequests());
        verify(mailer, times(1)).sendReminderTo(any(), any(), any(), any());
    }

    @Test
    void remind_unverified_rejected_andNothingSent() throws Exception {
        String admin = loginAndGetToken("admin@manyorder.app", SEED_DEMO_PASSWORD);
        registerAndGetToken("signup-b@test.com", "MERCHANT", null);
        User u = userRepository.findByEmail("signup-b@test.com").orElseThrow();
        u.setVerified(false);
        userRepository.save(u);

        mockMvc.perform(post("/admin/users/" + u.getId() + "/remind-signup")
                        .header("Authorization", "Bearer " + admin).contentType("application/json").content(BODY))
                .andExpect(status().isBadRequest());
        verify(mailer, never()).sendReminderTo(any(), any(), any(), any());
    }

    @Test
    void remind_requiresAdmin() throws Exception {
        String owner = registerAndGetToken("signup-c@test.com", "MERCHANT", null);
        long uid = userRepository.findByEmail("signup-c@test.com").orElseThrow().getId();
        mockMvc.perform(post("/admin/users/" + uid + "/remind-signup")
                        .header("Authorization", "Bearer " + owner).contentType("application/json").content(BODY))
                .andExpect(status().isForbidden());
        verify(mailer, never()).sendReminderTo(any(), any(), any(), any());
    }
}
