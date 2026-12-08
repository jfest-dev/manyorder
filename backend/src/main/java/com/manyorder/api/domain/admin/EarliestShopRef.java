package com.manyorder.api.domain.admin;

/** An owner's earliest shop (by creation time): the owner id it belongs to, and the shop's
 *  own id and name, so the "Signed up" list can show and open the person's first shop. */
public interface EarliestShopRef {
    Long getOwnerId();
    Long getId();
    String getName();
}
