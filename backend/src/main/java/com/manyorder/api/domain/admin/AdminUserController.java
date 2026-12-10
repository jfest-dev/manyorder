package com.manyorder.api.domain.admin;

import java.time.LocalDateTime;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import com.manyorder.api.domain.user.User;
import com.manyorder.api.domain.user.UserRepository;
import com.manyorder.api.security.CurrentUserService;

import jakarta.validation.Valid;

/**
 * Platform-admin actions on a person (not a shop). Today this is the reminder to an owner
 * who signed up but never opened a shop: it emails only a verified address, at most once
 * per {@value #REMIND_COOLDOWN_DAYS} days per person, and records an audit row. The limit
 * and "Reminded N ago" both come from the audit log (keyed on the user id), so no new table
 * or column is needed.
 */
@RestController
@RequestMapping("/admin/users")
public class AdminUserController {

    private static final int REMIND_COOLDOWN_DAYS = 3;

    private final UserRepository userRepository;
    private final CurrentUserService currentUserService;
    private final AdminAuditService adminAuditService;
    private final MerchantActionMailer merchantActionMailer;
    private final AdminAuditLogRepository adminAuditLogRepository;

    public AdminUserController(UserRepository userRepository, CurrentUserService currentUserService,
                              AdminAuditService adminAuditService, MerchantActionMailer merchantActionMailer,
                              AdminAuditLogRepository adminAuditLogRepository) {
        this.userRepository = userRepository;
        this.currentUserService = currentUserService;
        this.adminAuditService = adminAuditService;
        this.merchantActionMailer = merchantActionMailer;
        this.adminAuditLogRepository = adminAuditLogRepository;
    }

    @PostMapping("/{userId}/remind-signup")
    @Transactional
    public RemindResponse remindSignup(@PathVariable Long userId,
                                       @Valid @RequestBody RemindRequest request,
                                       Authentication authentication) {
        User admin = currentUserService.require(authentication);
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "No such person."));
        if (user.getEmail() == null || user.getEmail().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "This person has no email.");
        }
        // Never email an unverified address.
        if (!user.isVerified()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "This person's email is not verified.");
        }
        adminAuditLogRepository.findTop1ByTargetTypeAndTargetIdAndActionOrderByCreatedAtDesc("USER", userId, "REMIND_SIGNUP")
                .filter(last -> last.getCreatedAt().isAfter(LocalDateTime.now().minusDays(REMIND_COOLDOWN_DAYS)))
                .ifPresent(last -> { throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                        "This person was already reminded in the last " + REMIND_COOLDOWN_DAYS + " days."); });
        boolean sent = merchantActionMailer.sendReminderTo(user.getEmail(), user.getFullName(),
                request.subject().trim(), request.message().trim());
        // Snapshot the owner's name (or email when the name is missing) so the Activity feed
        // names who was reminded, even after a later rename.
        String ownerLabel = (user.getFullName() != null && !user.getFullName().isBlank())
                ? user.getFullName() : user.getEmail();
        var entry = adminAuditService.record(admin, "REMIND_SIGNUP", "USER", userId, null,
                null, sent, null, ownerLabel);
        return new RemindResponse(sent, entry.getCreatedAt().toString());
    }

    /** The subject and plain-text message the admin reviewed in the preview before sending. */
    public record RemindRequest(
            @jakarta.validation.constraints.NotBlank @jakarta.validation.constraints.Size(max = 150) String subject,
            @jakarta.validation.constraints.NotBlank @jakarta.validation.constraints.Size(max = 2000) String message) {}

    public record RemindResponse(boolean emailSent, String remindedAt) {}
}
