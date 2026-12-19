package com.manyorder.api.domain.realtime;

import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;

/**
 * The single place that holds live "new order" streams and pushes a tiny event to
 * the merchant screens allowed to see each store. All of the Server Sent Events
 * transport lives here on purpose: a later multi instance move (for example
 * Postgres LISTEN/NOTIFY) would replace only this class. Open streams use the
 * async servlet path, so they do not each hold a request worker thread.
 *
 * Today this is an in memory registry on a single instance, which is correct for
 * one backend. If two instances ever run, an order created on instance A would not
 * reach a stream held by instance B; the slow unseen count fallback still heals the
 * badge, and LISTEN/NOTIFY is the smallest later fix. Not built here.
 */
@Service
public class OrderStreamService {

    /** How long one stream may stay open before the client reconnects. The edge
     *  proxy (Railway) force closes an HTTP request near 15 minutes, which simply
     *  triggers the client's reconnect; this ceiling sits above that. */
    private static final long EMITTER_TIMEOUT_MS = 25 * 60 * 1000L;
    /** Heartbeat spacing, kept under the strictest edge idle timeout (Railway ~60s,
     *  Cloudflare ~100 to 125s) so a quiet stream is never seen as idle. */
    private static final long HEARTBEAT_MS = 25 * 1000L;
    /** Most concurrent streams one user (several tabs) may hold; oldest is evicted. */
    private static final int MAX_PER_USER = 5;

    private final ConcurrentHashMap<Long, CopyOnWriteArrayList<Registration>> byUser = new ConcurrentHashMap<>();
    private ScheduledExecutorService executor;

    /** One open stream: its emitter and the set of store ids it is allowed to see. */
    private record Registration(SseEmitter emitter, Set<Long> storeIds) {}

    @PostConstruct
    void start() {
        executor = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread t = new Thread(r, "order-stream");
            t.setDaemon(true);
            return t;
        });
        executor.scheduleAtFixedRate(this::sendHeartbeat, HEARTBEAT_MS, HEARTBEAT_MS, TimeUnit.MILLISECONDS);
    }

    @PreDestroy
    void stop() {
        if (executor != null) executor.shutdownNow();
        byUser.values().forEach(list -> list.forEach(reg -> complete(reg.emitter())));
        byUser.clear();
    }

    /** Open a stream for a user, limited to the stores they may see. */
    public SseEmitter open(Long userId, Set<Long> storeIds) {
        SseEmitter emitter = createEmitter();
        Registration reg = new Registration(emitter, Set.copyOf(storeIds));
        CopyOnWriteArrayList<Registration> list = byUser.computeIfAbsent(userId, k -> new CopyOnWriteArrayList<>());
        list.add(reg);
        // Cap concurrent streams per user: drop the oldest beyond the cap.
        while (list.size() > MAX_PER_USER) {
            Registration oldest = list.remove(0);
            complete(oldest.emitter());
        }
        emitter.onCompletion(() -> remove(userId, reg));
        emitter.onTimeout(() -> { complete(emitter); remove(userId, reg); });
        emitter.onError(e -> remove(userId, reg));
        // An opening comment plus a reconnect floor, so proxies flush and the client
        // has a retry baseline. Never lets a send error escape open().
        trySend(reg, SseEmitter.event().comment("connected").reconnectTime(5000));
        return emitter;
    }

    /** Fan a new order signal out to every open stream allowed to see that store.
     *  Each send is isolated, so one dead client never blocks the others. */
    public void publishNewOrder(Long storeId, Long orderId, Long orderNumber) {
        if (storeId == null) return;
        String data = "{\"storeId\":" + storeId + ",\"orderId\":" + orderId + ",\"orderNumber\":" + orderNumber + "}";
        byUser.forEach((userId, list) -> list.forEach(reg -> {
            if (reg.storeIds().contains(storeId)
                    && !trySend(reg, SseEmitter.event().name("new-order").data(data, MediaType.APPLICATION_JSON))) {
                remove(userId, reg);
            }
        }));
    }

    /**
     * Deliver only after the order's transaction commits, so the row is visible
     * when the screen reloads. The fan out runs off the request thread and is fully
     * guarded, so a delivery problem can never slow down or fail placing an order.
     */
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onNewOrder(NewOrderCreatedEvent event) {
        try {
            executor.execute(() -> {
                try {
                    publishNewOrder(event.storeId(), event.orderId(), event.orderNumber());
                } catch (Exception ignored) {
                    // A delivery failure must never ripple back into the committed order.
                }
            });
        } catch (Exception ignored) {
            // Executor unavailable (shutting down): drop the push, never fail the order.
        }
    }

    /** Overridable so tests can observe what is written without a servlet handler. */
    protected SseEmitter createEmitter() {
        return new SseEmitter(EMITTER_TIMEOUT_MS);
    }

    private void sendHeartbeat() {
        byUser.forEach((userId, list) -> list.forEach(reg -> {
            if (!trySend(reg, SseEmitter.event().comment("hb"))) remove(userId, reg);
        }));
    }

    /** Send on one emitter under its own lock, since the heartbeat and an event can
     *  race. Returns false (and completes the emitter) when the client is gone. */
    private boolean trySend(Registration reg, SseEmitter.SseEventBuilder event) {
        synchronized (reg) {
            try {
                reg.emitter().send(event);
                return true;
            } catch (Exception e) {
                complete(reg.emitter());
                return false;
            }
        }
    }

    private void complete(SseEmitter emitter) {
        try { emitter.complete(); } catch (Exception ignored) { /* already closed */ }
    }

    private void remove(Long userId, Registration reg) {
        CopyOnWriteArrayList<Registration> list = byUser.get(userId);
        if (list != null) {
            list.remove(reg);
            if (list.isEmpty()) byUser.remove(userId, list);
        }
    }

    // ---- Visible for tests ----
    int connectionCount() {
        return byUser.values().stream().mapToInt(CopyOnWriteArrayList::size).sum();
    }

    int connectionCount(Long userId) {
        CopyOnWriteArrayList<Registration> list = byUser.get(userId);
        return list == null ? 0 : list.size();
    }
}
