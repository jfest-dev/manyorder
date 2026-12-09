package com.manyorder.api.domain.admin;

/** A non-deleted shop's id and the id of the owner who runs it, so a merchant-keyed audit
 *  entry can be mapped back to its owner for the follow-up "Last contact". */
public interface ShopOwnerRef {
    Long getId();
    Long getOwnerId();
}
