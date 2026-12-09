package com.manyorder.api.domain.admin;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import com.manyorder.api.domain.user.User;
import com.manyorder.api.security.CurrentUserService;

/**
 * The "Owners who need help" follow-up queue, PLATFORM_ADMIN only via the existing /admin/**
 * rule in SecurityConfig. Reads are live; the only writes are the admin's snooze, done, reopen
 * and the WhatsApp-opened contact, each recorded in the audit log.
 */
@RestController
@RequestMapping("/admin/followups")
public class FollowupController {

    private static final int DEFAULT_SIZE = 25;
    private static final int MAX_SIZE = 100;

    private final FollowupService followupService;
    private final CurrentUserService currentUserService;

    public FollowupController(FollowupService followupService, CurrentUserService currentUserService) {
        this.followupService = followupService;
        this.currentUserService = currentUserService;
    }

    @GetMapping
    public FollowupsPage list(@RequestParam(required = false) String tab,
                              @RequestParam(required = false) String stage,
                              @RequestParam(required = false) String q,
                              @RequestParam(defaultValue = "1") int page,
                              @RequestParam(defaultValue = "25") int size) {
        int safeSize = size <= 0 ? DEFAULT_SIZE : Math.min(size, MAX_SIZE);
        return followupService.list(tab, stage, q, Math.max(1, page), safeSize);
    }

    @PostMapping("/snooze")
    public void snooze(@RequestBody DecisionRequest body, Authentication authentication) {
        User admin = currentUserService.require(authentication);
        try {
            followupService.snooze(admin, subjectType(body.subjectType()), requireId(body.subjectId()),
                    body.stage(), body.days() == null ? 0 : body.days());
        } catch (IllegalArgumentException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, e.getMessage());
        }
    }

    @PostMapping("/done")
    public void done(@RequestBody DecisionRequest body, Authentication authentication) {
        User admin = currentUserService.require(authentication);
        try {
            followupService.markDone(admin, subjectType(body.subjectType()), requireId(body.subjectId()), body.stage());
        } catch (IllegalArgumentException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, e.getMessage());
        }
    }

    @PostMapping("/reopen")
    public void reopen(@RequestBody DecisionRequest body, Authentication authentication) {
        User admin = currentUserService.require(authentication);
        try {
            followupService.reopen(admin, subjectType(body.subjectType()), requireId(body.subjectId()), body.stage());
        } catch (IllegalArgumentException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, e.getMessage());
        }
    }

    @PostMapping("/contact")
    public void contact(@RequestBody DecisionRequest body, Authentication authentication) {
        User admin = currentUserService.require(authentication);
        followupService.logContact(admin, subjectType(body.subjectType()), requireId(body.subjectId()));
    }

    private static FollowupSubjectType subjectType(String s) {
        if (s != null && s.trim().equalsIgnoreCase("shop")) return FollowupSubjectType.SHOP;
        if (s != null && s.trim().equalsIgnoreCase("owner")) return FollowupSubjectType.OWNER;
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "subjectType must be owner or shop.");
    }

    private static Long requireId(Long id) {
        if (id == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "subjectId is required.");
        return id;
    }

    /** One body for snooze, done, reopen and contact. days is only read for a snooze. */
    public record DecisionRequest(String subjectType, Long subjectId, String stage, Integer days) {}
}
