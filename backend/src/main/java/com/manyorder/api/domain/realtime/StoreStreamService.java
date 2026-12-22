package com.manyorder.api.domain.realtime;

import java.util.Queue;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;

/**
 * The single place that holds live "store changed" streams and pushes a tiny,
 * data-less signal to the open shop pages of a store whenever the merchant saves
 * something that storefront shows. All of the Server Sent Events transport lives
 * here on purpose, the twin of {@link OrderStreamService}: a later multi instance
 * move (for example Postgres LISTEN/NOTIFY) would replace only this class. Open
 * streams use the async servlet path, so they do not each hold a request worker
 * thread, and the fan out does no database work.
 *
 * This endpoint is public (no auth), so the registry is keyed by store and guarded
 * with caps: at most {@link #MAX_PER_STORE} streams per store (oldest evicted), at
 * most {@link #MAX_PER_IP} per client IP (the next open is refused), and a global
 * ceiling across all stores. Signals are coalesced per store: the first change is
 * sent at once, then a burst collapses into at most one trailing signal per second.
 *
 * Writes to a client are blocking, so one stalled client (a sleeping phone, a dead
 * connection) must never delay anyone else. A single scheduler fires the heartbeat
 * tick and the coalescing trailing sends; it writes to no client itself. Both the
 * heartbeat and the fan out hand each registration its own task on a small bounded
 * worker pool, so one slow client ties up at most one worker. Each registration
 * drains its own pending queue one send at a time, so a client's events keep their
 * order. When the worker queue is full the single send is dropped and that
 * registration is removed; the client reconnects, and the caller is never blocked.
 *
 * Today this is an in memory registry on a single instance, which is correct for one
 * backend. If two instances ever run, a change committed on instance A would not
 * reach a stream held by instance B; the shop page's quiet reload on tab focus still
 * heals it, and LISTEN/NOTIFY is the smallest later fix. Not built here.
 */
@Service
public class StoreStreamService {

    /** How long one stream may stay open before the client reconnects. The edge
     *  proxy (Railway) force closes an HTTP request near 15 minutes, which simply
     *  triggers the client's reconnect; this ceiling sits above that. */
    private static final long EMITTER_TIMEOUT_MS = 25 * 60 * 1000L;
    /** Heartbeat spacing, kept under the strictest edge idle timeout (Railway ~60s,
     *  Cloudflare ~100 to 125s) so a quiet stream is never seen as idle. */
    private static final long HEARTBEAT_MS = 25 * 1000L;
    /** Most concurrent streams one store may hold; the oldest is evicted past this. */
    static final int MAX_PER_STORE = 300;
    /** Most concurrent streams one client IP may hold; the next open is refused. */
    static final int MAX_PER_IP = 8;
    /** Global ceiling across every store; a new open past this is refused. */
    static final int MAX_GLOBAL = 5000;
    /** Per store coalescing window: a burst of changes becomes one trailing signal. */
    static final long COALESCE_MS = 1000L;
    /** Worker threads that do the blocking client writes. */
    private static final int WORKER_THREADS = 4;
    /** Bounded backlog of pending send tasks; a full queue drops and removes a client. */
    private static final int WORKER_QUEUE_CAPACITY = 1000;

    private final ConcurrentHashMap<Long, CopyOnWriteArrayList<Registration>> byStore = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, AtomicInteger> byIp = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<Long, Coalescer> coalescers = new ConcurrentHashMap<>();
    private final AtomicInteger globalCount = new AtomicInteger(0);
    private final Object openLock = new Object();
    private ScheduledExecutorService scheduler;
    private ThreadPoolExecutor workers;

    /** One open stream: its emitter, the store it watches, the client IP it is
     *  counted under, and its own ordered outbox drained one send at a time so this
     *  client never blocks another. */
    private static final class Registration {
        final Long storeId;
        final SseEmitter emitter;
        final String clientIp;
        final Queue<SseEmitter.SseEventBuilder> pending = new ConcurrentLinkedQueue<>();
        final AtomicBoolean draining = new AtomicBoolean(false);
        final AtomicBoolean removed = new AtomicBoolean(false);
        Registration(Long storeId, SseEmitter emitter, String clientIp) {
            this.storeId = storeId;
            this.emitter = emitter;
            this.clientIp = clientIp;
        }
    }

    /** Per store coalescing state: when the last signal went out, and whether a
     *  trailing send is already scheduled for the current burst. */
    private static final class Coalescer {
        boolean everSent = false;
        long lastSentAtMs = 0L;
        boolean trailingScheduled = false;
    }

    /** Thrown when a new open is refused by a cap. The controller maps it to a status. */
    public static final class StreamLimitExceededException extends RuntimeException {
        private final boolean global;
        public StreamLimitExceededException(boolean global) { this.global = global; }
        /** True when the global ceiling was hit (overloaded), false for the per IP cap. */
        public boolean isGlobal() { return global; }
    }

    @PostConstruct
    void start() {
        scheduler = Executors.newSingleThreadScheduledExecutor(r -> daemon(r, "store-stream-heartbeat"));
        AtomicInteger n = new AtomicInteger(1);
        workers = new ThreadPoolExecutor(
                WORKER_THREADS, WORKER_THREADS, 0L, TimeUnit.MILLISECONDS,
                new ArrayBlockingQueue<>(WORKER_QUEUE_CAPACITY),
                r -> daemon(r, "store-stream-worker-" + n.getAndIncrement()));
        // The tick only enqueues per client heartbeat tasks; it never writes itself.
        scheduler.scheduleAtFixedRate(this::heartbeatTick, HEARTBEAT_MS, HEARTBEAT_MS, TimeUnit.MILLISECONDS);
    }

    @PreDestroy
    void stop() {
        if (scheduler != null) scheduler.shutdownNow();
        if (workers != null) workers.shutdownNow();
        byStore.values().forEach(list -> list.forEach(reg -> complete(reg.emitter)));
        byStore.clear();
        byIp.clear();
        coalescers.clear();
        globalCount.set(0);
    }

    private static Thread daemon(Runnable r, String name) {
        Thread t = new Thread(r, name);
        t.setDaemon(true);
        return t;
    }

    /**
     * Open a stream watching one store on behalf of a client IP. Refused with a
     * {@link StreamLimitExceededException} when the per IP cap or the global ceiling
     * is reached. Past the per store cap the oldest stream of that store is evicted.
     */
    public SseEmitter open(Long storeId, String clientIp) {
        String ip = (clientIp == null || clientIp.isBlank()) ? "unknown" : clientIp;
        SseEmitter emitter = createEmitter();
        Registration reg = new Registration(storeId, emitter, ip);
        synchronized (openLock) {
            if (globalCount.get() >= maxGlobal()) {
                complete(emitter);
                throw new StreamLimitExceededException(true);
            }
            AtomicInteger ipCount = byIp.computeIfAbsent(ip, k -> new AtomicInteger(0));
            if (ipCount.get() >= maxPerIp()) {
                complete(emitter);
                throw new StreamLimitExceededException(false);
            }
            CopyOnWriteArrayList<Registration> list = byStore.computeIfAbsent(storeId, k -> new CopyOnWriteArrayList<>());
            list.add(reg);
            ipCount.incrementAndGet();
            globalCount.incrementAndGet();
            // Cap concurrent streams per store: drop the oldest beyond the cap.
            while (list.size() > maxPerStore()) {
                Registration oldest = list.get(0);
                list.remove(0);
                releaseCounts(oldest);
                complete(oldest.emitter);
            }
        }
        emitter.onCompletion(() -> remove(reg));
        emitter.onTimeout(() -> { complete(emitter); remove(reg); });
        emitter.onError(e -> remove(reg));
        // An opening comment plus a reconnect floor, so proxies flush and the client
        // has a retry baseline. Goes through the same per client outbox as everything.
        enqueue(reg, SseEmitter.event().comment("connected").reconnectTime(5000));
        return emitter;
    }

    /**
     * Signal that a store changed, with per store coalescing: the first change in a
     * quiet window goes out at once, and any burst that follows within
     * {@link #COALESCE_MS} collapses into a single trailing signal. Non blocking.
     */
    public void publishStoreChanged(Long storeId) {
        if (storeId == null) return;
        Coalescer c = coalescers.computeIfAbsent(storeId, k -> new Coalescer());
        synchronized (c) {
            long now = nowMs();
            if (!c.everSent || now - c.lastSentAtMs >= COALESCE_MS) {
                c.everSent = true;
                c.lastSentAtMs = now;
                fanOut(storeId);
            } else if (!c.trailingScheduled) {
                c.trailingScheduled = true;
                long delay = COALESCE_MS - (now - c.lastSentAtMs);
                schedule(() -> {
                    synchronized (c) {
                        c.trailingScheduled = false;
                        c.lastSentAtMs = nowMs();
                    }
                    fanOut(storeId);
                }, delay);
            }
            // else: inside the window with a trailing send already pending, so collapse.
        }
    }

    /**
     * Deliver only after the change's transaction has committed. The merchant write
     * controllers are not transactional, so when the publishing aspect runs after the
     * controller returns the service transaction has already committed; {@code
     * fallbackExecution = true} then fires this at once. If a future caller publishes
     * inside a transaction instead, it is held until that transaction commits, so a
     * signal is never sent before the data is visible. Guarded, so a delivery problem
     * can never ripple back into the committed save.
     */
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onStoreChanged(StoreChangedEvent event) {
        try {
            publishStoreChanged(event.storeId());
        } catch (Exception ignored) {
            // A delivery problem must never ripple back into the committed save.
        }
    }

    /** Fan the data-less signal out to every open stream of that store. Each client's
     *  send is handed to the worker pool as its own task, so one stuck client cannot
     *  delay the others. */
    private void fanOut(Long storeId) {
        CopyOnWriteArrayList<Registration> list = byStore.get(storeId);
        if (list == null) return;
        // A non empty data line is required: browsers drop an event whose data buffer
        // is empty, so a one byte filler stands in; it carries no store detail.
        list.forEach(reg -> enqueue(reg, SseEmitter.event().name("store-changed").data("1", MediaType.TEXT_PLAIN)));
    }

    /** Overridable so tests can observe what is written without a servlet handler. */
    protected SseEmitter createEmitter() {
        return new SseEmitter(EMITTER_TIMEOUT_MS);
    }

    /** Overridable so tests can drive the queue full path deterministically. */
    protected void executeOnWorker(Runnable task) {
        workers.execute(task);
    }

    /** The caps, as overridable accessors so a test can shrink them without opening
     *  thousands of streams. Production values are the constants above. */
    protected int maxPerStore() { return MAX_PER_STORE; }
    protected int maxPerIp() { return MAX_PER_IP; }
    protected int maxGlobal() { return MAX_GLOBAL; }

    /** Overridable so tests can control the coalescing clock. */
    protected long nowMs() {
        return System.currentTimeMillis();
    }

    /** Overridable so tests can run the trailing coalesced send deterministically. */
    protected void schedule(Runnable task, long delayMs) {
        scheduler.schedule(task, delayMs, TimeUnit.MILLISECONDS);
    }

    /** The heartbeat tick: enqueue one heartbeat per client, never write here. */
    private void heartbeatTick() {
        byStore.forEach((storeId, list) -> list.forEach(reg -> enqueue(reg, SseEmitter.event().comment("hb"))));
    }

    /** Append to a client's outbox and make sure it is being drained. */
    private void enqueue(Registration reg, SseEmitter.SseEventBuilder event) {
        reg.pending.add(event);
        scheduleDrain(reg);
    }

    /** Schedule one drain task for a client if it is not already draining. A full
     *  worker queue drops this client's pending sends and removes it (it reconnects). */
    private void scheduleDrain(Registration reg) {
        if (reg.draining.compareAndSet(false, true)) {
            try {
                executeOnWorker(() -> drain(reg));
            } catch (RejectedExecutionException rejected) {
                reg.draining.set(false);
                reg.pending.clear();
                complete(reg.emitter);
                remove(reg);
            }
        }
    }

    /** Drain one client's outbox in order, under its own lock so a heartbeat and an
     *  event for this client never interleave. A failed write means the client is
     *  gone: stop, complete and remove it. Runs on a worker thread. */
    private void drain(Registration reg) {
        try {
            synchronized (reg) {
                SseEmitter.SseEventBuilder event;
                while ((event = reg.pending.poll()) != null) {
                    try {
                        reg.emitter.send(event);
                    } catch (Exception e) {
                        reg.pending.clear();
                        complete(reg.emitter);
                        remove(reg);
                        return;
                    }
                }
            }
        } finally {
            reg.draining.set(false);
            // An item added between the empty poll and resetting the flag would be
            // left unsent, so re-check and reschedule if needed.
            if (!reg.pending.isEmpty()) scheduleDrain(reg);
        }
    }

    private void complete(SseEmitter emitter) {
        try { emitter.complete(); } catch (Exception ignored) { /* already closed */ }
    }

    /** Remove a registration from its store list and release its IP and global counts
     *  exactly once, however many lifecycle callbacks fire. */
    private void remove(Registration reg) {
        CopyOnWriteArrayList<Registration> list = byStore.get(reg.storeId);
        if (list != null) {
            list.remove(reg);
            if (list.isEmpty()) byStore.remove(reg.storeId, list);
        }
        releaseCounts(reg);
    }

    /** Drop this registration's IP and global counts once. */
    private void releaseCounts(Registration reg) {
        if (!reg.removed.compareAndSet(false, true)) return;
        globalCount.decrementAndGet();
        byIp.computeIfPresent(reg.clientIp, (k, count) -> count.decrementAndGet() <= 0 ? null : count);
    }

    // ---- Visible for tests ----
    int connectionCount() {
        return byStore.values().stream().mapToInt(CopyOnWriteArrayList::size).sum();
    }

    int connectionCount(Long storeId) {
        CopyOnWriteArrayList<Registration> list = byStore.get(storeId);
        return list == null ? 0 : list.size();
    }

    int ipCount(String clientIp) {
        AtomicInteger count = byIp.get(clientIp);
        return count == null ? 0 : count.get();
    }

    int globalCount() {
        return globalCount.get();
    }
}
