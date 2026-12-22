package com.manyorder.api.domain.realtime;

import java.lang.reflect.Parameter;

import org.aspectj.lang.JoinPoint;
import org.aspectj.lang.annotation.AfterReturning;
import org.aspectj.lang.annotation.Aspect;
import org.aspectj.lang.annotation.Pointcut;
import org.aspectj.lang.reflect.MethodSignature;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Component;
import org.springframework.web.bind.annotation.PathVariable;

/**
 * The one central place that turns a successful merchant save into a
 * {@link StoreChangedEvent}, so no future endpoint has to remember to signal. It
 * advises the mutating methods (POST, PUT, PATCH, DELETE mappings, never GET) of the
 * four merchant controllers that change what a storefront shows, reads the
 * {@code storeId} path variable uniformly, and publishes exactly one event per call.
 *
 * It runs @AfterReturning, so it fires only when the controller method returns
 * normally (a failed save throws and publishes nothing). Those controllers are not
 * transactional, so by the time the method returns the service's own transaction has
 * already committed; {@link StoreStreamService} listens with fallback execution and
 * delivers at once. Store create carries no {@code storeId} (there is no open shop
 * page for a store that does not exist yet) and is skipped.
 */
@Aspect
@Component
public class StoreChangePublishingAspect {

    private final ApplicationEventPublisher eventPublisher;

    public StoreChangePublishingAspect(ApplicationEventPublisher eventPublisher) {
        this.eventPublisher = eventPublisher;
    }

    /** The four merchant controllers whose writes change storefront-visible data. */
    @Pointcut("within(com.manyorder.api.domain.merchant.MerchantStoreController) "
            + "|| within(com.manyorder.api.domain.merchant.MerchantProductController) "
            + "|| within(com.manyorder.api.domain.merchant.MerchantDiscountController) "
            + "|| within(com.manyorder.api.domain.merchant.MerchantCategoryController)")
    void merchantWriteControllers() {}

    /** A state changing request mapping; GET is deliberately excluded. */
    @Pointcut("@annotation(org.springframework.web.bind.annotation.PostMapping) "
            + "|| @annotation(org.springframework.web.bind.annotation.PutMapping) "
            + "|| @annotation(org.springframework.web.bind.annotation.PatchMapping) "
            + "|| @annotation(org.springframework.web.bind.annotation.DeleteMapping)")
    void mutatingMapping() {}

    @AfterReturning("merchantWriteControllers() && mutatingMapping()")
    public void publishStoreChanged(JoinPoint joinPoint) {
        Long storeId = extractStoreId(joinPoint);
        if (storeId != null) {
            eventPublisher.publishEvent(new StoreChangedEvent(storeId));
        }
    }

    /**
     * The {@code storeId} path variable of the advised call, or null when the method
     * has none (store create). Matches the @PathVariable whose resolved name is
     * {@code storeId}, so a future endpoint that nests under a different variable name
     * is caught by the guard test rather than silently losing its signal.
     */
    static Long extractStoreId(JoinPoint joinPoint) {
        MethodSignature signature = (MethodSignature) joinPoint.getSignature();
        Parameter[] params = signature.getMethod().getParameters();
        Object[] args = joinPoint.getArgs();
        for (int i = 0; i < params.length; i++) {
            PathVariable pathVariable = params[i].getAnnotation(PathVariable.class);
            if (pathVariable == null) {
                continue;
            }
            String name = !pathVariable.value().isBlank() ? pathVariable.value()
                    : (!pathVariable.name().isBlank() ? pathVariable.name() : params[i].getName());
            if ("storeId".equals(name) && args[i] instanceof Long id) {
                return id;
            }
        }
        return null;
    }
}
