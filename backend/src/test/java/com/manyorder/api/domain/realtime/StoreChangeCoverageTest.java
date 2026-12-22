package com.manyorder.api.domain.realtime;

import java.lang.reflect.Method;
import java.lang.reflect.Parameter;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

import org.junit.jupiter.api.Test;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;

import com.manyorder.api.domain.merchant.MerchantCategoryController;
import com.manyorder.api.domain.merchant.MerchantDiscountController;
import com.manyorder.api.domain.merchant.MerchantProductController;
import com.manyorder.api.domain.merchant.MerchantStoreController;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Guard for the central publishing aspect: every state changing endpoint (POST, PUT,
 * PATCH, DELETE) of the four merchant controllers must expose a {@code storeId} path
 * variable the aspect can read, so a future endpoint cannot silently forget to
 * signal a store change. The single documented exception is store create, which has
 * no store yet. If someone adds a mutating endpoint without a {@code storeId}, or
 * removes the store-create exception, this test fails.
 */
class StoreChangeCoverageTest {

    private static final Class<?>[] CONTROLLERS = {
            MerchantStoreController.class,
            MerchantProductController.class,
            MerchantDiscountController.class,
            MerchantCategoryController.class,
    };

    /** Methods that legitimately have no storeId: creating a store (no store yet). */
    private static final Set<String> ALLOWED_WITHOUT_STORE_ID = Set.of(
            "MerchantStoreController#createStore");

    @Test
    void everyMutatingMerchantEndpointExposesAStoreIdForTheAspect() {
        List<String> offenders = new ArrayList<>();
        int mutatingEndpoints = 0;

        for (Class<?> controller : CONTROLLERS) {
            for (Method method : controller.getDeclaredMethods()) {
                if (!isMutatingMapping(method)) {
                    continue;
                }
                mutatingEndpoints++;
                String id = controller.getSimpleName() + "#" + method.getName();
                boolean hasStoreId = hasStoreIdPathVariable(method);
                if (!hasStoreId && !ALLOWED_WITHOUT_STORE_ID.contains(id)) {
                    offenders.add(id);
                }
            }
        }

        assertTrue(mutatingEndpoints > 0, "the controllers should expose mutating endpoints to guard");
        assertTrue(offenders.isEmpty(),
                "these mutating endpoints expose no storeId, so the aspect cannot signal a store change: " + offenders);
    }

    @Test
    void storeCreateIsTheOnlyMutatingEndpointWithoutAStoreId() {
        // Keeps the allowlist honest: if store create gains a storeId, or any other
        // endpoint loses one, the allowlist must be revisited.
        for (Class<?> controller : CONTROLLERS) {
            for (Method method : controller.getDeclaredMethods()) {
                if (!isMutatingMapping(method)) {
                    continue;
                }
                String id = controller.getSimpleName() + "#" + method.getName();
                if (ALLOWED_WITHOUT_STORE_ID.contains(id)) {
                    assertFalse(hasStoreIdPathVariable(method), id + " is allowlisted but now has a storeId");
                }
            }
        }
    }

    private static boolean isMutatingMapping(Method method) {
        return method.isAnnotationPresent(PostMapping.class)
                || method.isAnnotationPresent(PutMapping.class)
                || method.isAnnotationPresent(PatchMapping.class)
                || method.isAnnotationPresent(DeleteMapping.class);
    }

    /** True when a parameter's @PathVariable resolves to the name "storeId", using the
     *  same rule the aspect applies. */
    private static boolean hasStoreIdPathVariable(Method method) {
        for (Parameter param : method.getParameters()) {
            PathVariable pathVariable = param.getAnnotation(PathVariable.class);
            if (pathVariable == null) {
                continue;
            }
            String name = !pathVariable.value().isBlank() ? pathVariable.value()
                    : (!pathVariable.name().isBlank() ? pathVariable.name() : param.getName());
            if ("storeId".equals(name)) {
                return true;
            }
        }
        return false;
    }
}
