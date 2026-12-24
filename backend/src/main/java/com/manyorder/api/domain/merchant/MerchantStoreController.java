package com.manyorder.api.domain.merchant;

import java.util.ArrayList;
import java.util.List;

import java.time.LocalDateTime;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import com.manyorder.api.common.MoneyValidation;
import com.manyorder.api.domain.upload.CloudinaryImageService;
import com.manyorder.api.domain.user.User;
import com.manyorder.api.domain.user.UserRole;
import com.manyorder.api.security.CurrentUserService;
import com.manyorder.api.security.StoreAccessService;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/merchant/stores")
public class MerchantStoreController {

    private final MerchantRepository merchantRepository;
    private final CurrentUserService currentUserService;
    private final StoreAccessService storeAccessService;
    private final PasswordEncoder passwordEncoder;
    private final StoreLimitService storeLimitService;
    private final CloudinaryImageService imageService;
    private final com.manyorder.api.domain.storeemailverification.StoreEmailVerificationService storeEmailVerificationService;
    private final SlugService slugService;
    private final com.manyorder.api.config.DemoAccount demoAccount;
    private final String supportEmail;

    public MerchantStoreController(MerchantRepository merchantRepository,
                                   CurrentUserService currentUserService,
                                   StoreAccessService storeAccessService,
                                   PasswordEncoder passwordEncoder,
                                   StoreLimitService storeLimitService,
                                   CloudinaryImageService imageService,
                                   com.manyorder.api.domain.storeemailverification.StoreEmailVerificationService storeEmailVerificationService,
                                   SlugService slugService,
                                   com.manyorder.api.config.DemoAccount demoAccount,
                                   @org.springframework.beans.factory.annotation.Value("${app.support.email:support@manyorder.app}") String supportEmail) {
        this.merchantRepository = merchantRepository;
        this.currentUserService = currentUserService;
        this.storeAccessService = storeAccessService;
        this.passwordEncoder = passwordEncoder;
        this.storeLimitService = storeLimitService;
        this.imageService = imageService;
        this.storeEmailVerificationService = storeEmailVerificationService;
        this.slugService = slugService;
        this.demoAccount = demoAccount;
        this.supportEmail = supportEmail;
    }

    /** Store management is owner-only; a STAFF account gets its store from the login response. */
    @GetMapping
    public StoreListResponse myStores(Authentication authentication) {
        User user = requireMerchant(authentication);
        List<StoreResponse> stores = merchantRepository.findWithOwnerByOwnerAndArchivedAtIsNullOrderByCreatedAtAsc(user)
                .stream()
                .map(StoreResponse::new)
                .toList();
        return new StoreListResponse(stores, Merchant.MAX_STORES_PER_OWNER, supportEmail);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public StoreResponse createStore(@Valid @RequestBody CreateStoreRequest request,
                                     Authentication authentication) {
        User user = requireMerchant(authentication);

        if (storeLimitService.isAtActiveStoreLimit(user)) {
            int max = storeLimitService.maxActiveStores(user);
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Store limit reached (" + max + " of " + max + ")");
        }

        String slug = resolveSlug(request.getSlug(), request.getStoreName());

        Merchant merchant = new Merchant(user, request.getStoreName().trim(), slug,
                request.getStoreEmail(), request.getStorePhone());
        merchant.setBusinessType(request.getBusinessType());
        merchant.setCurrency(normalizeCurrency(request.getCurrency()));
        merchant.setThemeColor(request.getThemeColor());
        merchant.setLogoUrl(request.getLogoUrl());
        merchant.setStoreDescription(request.getStoreDescription());
        merchant.setOperatingHours(request.getOperatingHours());
        merchant.setStreetAddress(request.getStreetAddress());
        merchant.setCity(request.getCity());
        merchant.setPostalCode(request.getPostalCode());
        merchant.setPaymentInstruction(request.getPaymentInstruction());
        merchant.setDeliveryFee(request.getDeliveryFee());
        merchant.setFreeDeliveryThreshold(request.getFreeDeliveryThreshold());

        merchantRepository.save(merchant);
        storeEmailVerificationService.autoSendIfNeeded(merchant); // confirm the new store email
        return new StoreResponse(merchant);
    }

    /** Store settings (Module 11). Owner only; slug changes re-checked for uniqueness. */
    @PatchMapping("/{storeId}")
    public StoreResponse updateStore(@PathVariable Long storeId,
                                     @Valid @RequestBody UpdateStoreRequest request,
                                     Authentication authentication) {
        User user = requireMerchant(authentication);
        Merchant merchant = storeAccessService.requireOwnedStore(user, storeId);
        String emailBefore = com.manyorder.api.domain.storeemailverification.StoreEmail.normalize(merchant.getEmail());

        if (request.getStoreName() != null && !request.getStoreName().isBlank()) {
            merchant.setName(request.getStoreName().trim());
        }
        if (request.getSlug() != null && !request.getSlug().isBlank()) {
            String slug = slugService.normalize(request.getSlug());
            slugService.requireAssignableFormat(slug);
            if (!slug.equals(merchant.getSlug()) && slugService.isTaken(slug)) {
                throw new ResponseStatusException(SlugService.UNAVAILABLE_STATUS, SlugService.UNAVAILABLE_MESSAGE);
            }
            merchant.setSlug(slug);
        }
        if (request.getStoreEmail() != null) merchant.setEmail(request.getStoreEmail());
        if (request.getStorePhone() != null) merchant.setPhoneNumber(request.getStorePhone());
        if (request.getBusinessType() != null) merchant.setBusinessType(request.getBusinessType());
        if (request.getCurrency() != null) merchant.setCurrency(normalizeCurrency(request.getCurrency()));
        if (request.getThemeColor() != null) merchant.setThemeColor(request.getThemeColor());
        // Empty string clears the logo (Remove affordance); null leaves it unchanged.
        // When the logo is cleared or replaced we remember the old URL so its now-
        // orphaned file can be deleted from the image host after the save commits.
        String orphanedLogo = null;
        if (request.getLogoUrl() != null) {
            String newLogo = request.getLogoUrl().isBlank() ? null : request.getLogoUrl();
            String oldLogo = merchant.getLogoUrl();
            if (!java.util.Objects.equals(newLogo, oldLogo)) {
                merchant.setLogoUrl(newLogo);
                orphanedLogo = oldLogo; // null when there was no prior logo
            }
        }
        if (request.getStoreDescription() != null) merchant.setStoreDescription(request.getStoreDescription());
        if (request.getOperatingHours() != null) merchant.setOperatingHours(request.getOperatingHours());
        if (request.getPaymentInstruction() != null) merchant.setPaymentInstruction(request.getPaymentInstruction());
        if (request.getDeliveryFee() != null) merchant.setDeliveryFee(request.getDeliveryFee());
        if (request.getStreetAddress() != null) merchant.setStreetAddress(request.getStreetAddress());
        if (request.getCity() != null) merchant.setCity(request.getCity());
        if (request.getPostalCode() != null) merchant.setPostalCode(request.getPostalCode());
        if (request.getNotifyNewOrderEmail() != null) merchant.setNotifyNewOrderEmail(request.getNotifyNewOrderEmail());
        if (request.getNotifyLowStockEmail() != null) merchant.setNotifyLowStockEmail(request.getNotifyLowStockEmail());
        if (request.getNotifyNewOrderWhatsapp() != null) merchant.setNotifyNewOrderWhatsapp(request.getNotifyNewOrderWhatsapp());
        if (request.getNotifyUrgentWhatsapp() != null) merchant.setNotifyUrgentWhatsapp(request.getNotifyUrgentWhatsapp());
        if (request.getItemNotesEnabled() != null) merchant.setItemNotesEnabled(request.getItemNotesEnabled());
        if (request.getCheckoutMode() != null) {
            try {
                merchant.setCheckoutMode(CheckoutMode.valueOf(request.getCheckoutMode().trim().toUpperCase()));
            } catch (IllegalArgumentException e) {
                throw new org.springframework.web.server.ResponseStatusException(
                        org.springframework.http.HttpStatus.BAD_REQUEST, "Unknown checkout mode.");
            }
        }
        if (request.getShowAddressInPreview() != null) merchant.setShowAddressInPreview(request.getShowAddressInPreview());
        // Payment options are validated against the store's (possibly just-changed)
        // currency. Null leaves the stored value unchanged; a provided list may not
        // be empty for a fulfilment mode the store actually offers.
        if (request.getPickupPaymentOptions() != null) {
            boolean offersPickup = !"DELIVERY_ONLY".equals(merchant.getFulfilmentMode());
            merchant.setPickupPaymentOptions(resolvePaymentOptions(
                    request.getPickupPaymentOptions(), merchant.getCurrency(), offersPickup, "pickup"));
        }
        if (request.getDeliveryPaymentOptions() != null) {
            boolean offersDelivery = !"PICKUP_ONLY".equals(merchant.getFulfilmentMode());
            merchant.setDeliveryPaymentOptions(resolvePaymentOptions(
                    request.getDeliveryPaymentOptions(), merchant.getCurrency(), offersDelivery, "delivery"));
        }

        merchantRepository.save(merchant);

        // If the store email was set or changed to an unverified address, confirm it.
        String emailAfter = com.manyorder.api.domain.storeemailverification.StoreEmail.normalize(merchant.getEmail());
        if (emailAfter != null && !emailAfter.equals(emailBefore)) {
            storeEmailVerificationService.autoSendIfNeeded(merchant);
        }

        // Delete the replaced/removed logo only after the new state is committed,
        // so a failed save never strands us without the file we still reference.
        if (orphanedLogo != null && !orphanedLogo.isBlank()) {
            imageService.deleteByUrl(orphanedLogo);
        }

        return new StoreResponse(merchant);
    }

    /**
     * Soft-delete (archive) a store. Owner-only, and the owner must re-enter
     * their account password, verified here so a wrong password archives
     * nothing. Archiving is atomic with verification: we resolve the owned
     * store first (404 if missing/foreign/already-archived), then check the
     * password (403 on mismatch), then set the archive marker. The row and all
     * its orders/products/customers are preserved; the slug stays reserved.
     */
    @PostMapping("/{storeId}/archive")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void archiveStore(@PathVariable Long storeId,
                             @Valid @RequestBody ArchiveStoreRequest request,
                             Authentication authentication) {
        User user = requireMerchant(authentication);
        if (demoAccount.is(user)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "This is a demo account.");
        }
        Merchant merchant = storeAccessService.requireOwnedStore(user, storeId);

        if (!com.manyorder.api.common.Passwords.matches(passwordEncoder, request.getPassword().trim(), user.getPasswordHash())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Incorrect password");
        }

        merchant.setArchivedAt(LocalDateTime.now());
        merchantRepository.save(merchant);
    }

    /**
     * Delivery configuration (dedicated Delivery screen). Owner-only, absolute
     * semantics: a null deliveryFee means "to be confirmed by seller"; a null
     * threshold means no free-delivery threshold.
     */
    @PatchMapping("/{storeId}/delivery")
    public StoreResponse updateDelivery(@PathVariable Long storeId,
                                        @Valid @RequestBody DeliverySettingsRequest request,
                                        Authentication authentication) {
        User user = requireMerchant(authentication);
        Merchant merchant = storeAccessService.requireOwnedStore(user, storeId);
        MoneyValidation.requireValidScale(request.getDeliveryFee(), merchant.getCurrency(), "Delivery fee");
        MoneyValidation.requireValidScale(request.getFreeDeliveryThreshold(), merchant.getCurrency(), "Free-delivery amount");
        merchant.setDeliveryFee(request.getDeliveryFee());
        merchant.setFreeDeliveryThreshold(request.getFreeDeliveryThreshold());
        String tbcMessage = request.getDeliveryToBeConfirmedMessage();
        merchant.setDeliveryToBeConfirmedMessage(tbcMessage != null && tbcMessage.isBlank() ? null : tbcMessage);
        if (request.getFulfilmentMode() != null) {
            String mode = request.getFulfilmentMode();
            if (!mode.equals("BOTH") && !mode.equals("PICKUP_ONLY") && !mode.equals("DELIVERY_ONLY")) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid fulfilment mode: " + mode);
            }
            merchant.setFulfilmentMode(mode);
        }
        merchantRepository.save(merchant);
        return new StoreResponse(merchant);
    }

    /** Owner or assigned staff may read a store's details. */
    @GetMapping("/{storeId}")
    public StoreResponse getStore(@PathVariable Long storeId, Authentication authentication) {
        User user = currentUserService.require(authentication);
        Merchant merchant = storeAccessService.requireStoreMembership(user, storeId);
        return new StoreResponse(merchant);
    }

    private User requireMerchant(Authentication authentication) {
        User user = currentUserService.require(authentication);
        if (user.getRole() != UserRole.MERCHANT) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Merchant role required");
        }
        return user;
    }

    private String resolveSlug(String requested, String storeName) {
        if (requested != null && !requested.isBlank()) {
            // Explicit slug: must be well-formed, within length, not reserved, not taken.
            String base = slugService.normalize(requested);
            slugService.requireAssignableFormat(base);
            if (slugService.isTaken(base)) {
                throw new ResponseStatusException(SlugService.UNAVAILABLE_STATUS, SlugService.UNAVAILABLE_MESSAGE);
            }
            return base;
        }
        // Auto-derived from the name: cap length, skip reserved words, and de-dupe.
        String base = slugService.capBase(slugify(storeName), 0);
        if (base.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Store link cannot be empty");
        }
        String candidate = base;
        int suffix = 2;
        while (slugService.isTaken(candidate) || slugService.isReserved(candidate)) {
            String suf = "-" + suffix++;
            candidate = slugService.capBase(base, suf.length()) + suf;
        }
        return candidate;
    }

    /**
     * Validate and canonicalise a requested payment option list for the store's
     * currency. Rejects any name that is not an option of that currency (400), and
     * rejects an empty list when the store offers that fulfilment mode (the
     * storefront would have nothing to show). Returns the comma separated store
     * value, or null when the list is empty for a mode the store does not offer
     * (which resets it to "all on").
     */
    private String resolvePaymentOptions(List<String> requested, String currency, boolean modeOffered, String modeLabel) {
        List<String> canonical = new ArrayList<>();
        for (String raw : requested) {
            if (raw == null || raw.isBlank()) continue;
            String c = PaymentOptions.canonical(raw.trim(), currency);
            if (c == null) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "Unknown payment option for this store: " + raw.trim());
            }
            if (!PaymentOptions.containsIgnoreCase(canonical, c)) canonical.add(c);
        }
        if (canonical.isEmpty() && modeOffered) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Choose at least one " + modeLabel + " payment option.");
        }
        return PaymentOptions.join(canonical);
    }

    private String normalizeCurrency(String raw) {
        String value = raw == null ? "SGD" : raw.trim().toUpperCase();
        if (!value.equals("SGD") && !value.equals("IDR")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Currency must be SGD or IDR");
        }
        return value;
    }

    private String slugify(String input) {
        String s = input == null ? "" : input.toLowerCase().trim()
                .replaceAll("[^a-z0-9\\s-]", "")
                .replaceAll("\\s+", "-")
                .replaceAll("-+", "-");
        return s.replaceAll("^-|-$", "");
    }
}
