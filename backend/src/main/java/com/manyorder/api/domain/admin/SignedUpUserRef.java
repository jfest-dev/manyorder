package com.manyorder.api.domain.admin;

import java.time.LocalDateTime;

/** A merchant account that signed up, for the dashboard "Signed up" list: who they are,
 *  their contact email (already shown elsewhere in the admin console) and when they signed
 *  up. The shop, if any, is joined separately. No phone. */
public interface SignedUpUserRef {
    Long getId();
    String getName();
    String getEmail();
    LocalDateTime getCreatedAt();
}
