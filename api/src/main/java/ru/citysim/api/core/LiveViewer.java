package ru.citysim.api.core;

import ru.citysim.model.json.JsonWriter;
import ru.citysim.simulation.City;
import ru.citysim.simulation.CityState;
import ru.citysim.simulation.CityViewJson;

/**
 * Живой просмотр: проигрывает историю города глава за главой с выбранной скоростью
 * и стримит изменения подписчикам. Если эволюция ещё не нашла чемпиона следующей эпохи —
 * ждёт. После современной эпохи город живёт бесконечно, пока его не остановят.
 */
public final class LiveViewer {

    public static final double MIN_SPEED = 0.5;
    public static final double MAX_SPEED = 60;

    private final RunSession s;
    private final RunManager m;
    private final Object lock = new Object();
    private City city;
    private int chapter = -1;
    private boolean living;
    private String state = "idle";
    private volatile double speed = 2;
    private volatile boolean paused;
    private volatile boolean running;
    private Thread thread;
    private int sinceOverlay;

    LiveViewer(RunSession s, RunManager m) {
        this.s = s;
        this.m = m;
    }

    synchronized void ensureStarted() {
        if (thread != null && thread.isAlive()) {
            return;
        }
        running = true;
        thread = new Thread(this::loop, "viewer-" + s.id);
        thread.setDaemon(true);
        thread.start();
    }

    synchronized void stop() {
        running = false;
        if (thread != null) {
            thread.interrupt();
        }
    }

    public double speed() {
        return speed;
    }

    public boolean paused() {
        return paused;
    }

    public String state() {
        return state;
    }

    public int chapter() {
        return chapter;
    }

    public void setSpeed(double ticksPerSecond) {
        speed = Math.max(MIN_SPEED, Math.min(MAX_SPEED, ticksPerSecond));
        announce();
    }

    public void setPaused(boolean p) {
        paused = p;
        announce();
    }

    private void loop() {
        long next = System.nanoTime();
        while (running) {
            String msg = null;
            String snap = null;
            synchronized (lock) {
                if (city == null) {
                    initCity();
                    snap = CityViewJson.snapshot(city, "snapshot");
                }
                if (!paused) {
                    try {
                        msg = advance();
                    } catch (RuntimeException e) {
                        state = "error";
                        s.message = "Ошибка просмотра: " + e.getMessage();
                        running = false;
                    }
                }
            }
            if (snap != null) {
                m.broadcast(s.id, snap);
                announce();
            }
            if (msg != null) {
                m.broadcast(s.id, msg);
            }
            long delay = (long) (1e9 / speed);
            long now = System.nanoTime();
            next += delay;
            if (next < now - 1_000_000_000L) {
                next = now;
            }
            long sleep = next - now;
            if (paused || msg == null) {
                sleep = Math.max(sleep, 150_000_000L);
                next = now + sleep;
            }
            if (sleep > 0) {
                try {
                    Thread.sleep(sleep / 1_000_000L, (int) (sleep % 1_000_000L));
                } catch (InterruptedException e) {
                    if (!running) {
                        return;
                    }
                }
            }
        }
    }

    private void initCity() {
        city = m.initialCity(s);
        city.setTrackChanges(true);
        if (m.isImported(s)) {
            living = true;
            state = "living";
        }
    }

    /** Один шаг просмотра. Возвращает JSON для подписчиков или null, если город ждёт. */
    private String advance() {
        city.clearChanges();
        if (!living) {
            if (chapter < 0) {
                if (s.chapters.isEmpty()) {
                    setState(s.evolving() ? "waiting" : "ended");
                    return null;
                }
                chapter = 0;
                Story.enter(city, s.chapters.get(0));
                setState("playing");
            }
            if (Story.done(city)) {
                if (city.epoch().isLast() && city.thresholdReached()) {
                    living = true;
                    setState("living");
                } else if (s.chapters.size() > chapter + 1) {
                    Story.close(city);
                    chapter++;
                    Story.enter(city, s.chapters.get(chapter));
                    setState("playing");
                } else {
                    setState(s.evolving() ? "waiting" : "ended");
                    return null;
                }
            }
        }
        long t0 = System.nanoTime();
        city.step();
        m.metrics().tickDuration(System.nanoTime() - t0);
        boolean overlays = ++sinceOverlay >= 4;
        if (overlays) {
            sinceOverlay = 0;
        }
        return CityViewJson.delta(city, overlays);
    }

    private void setState(String st) {
        if (!st.equals(state)) {
            state = st;
            announce();
        }
    }

    void announce() {
        m.broadcast(s.id, info());
    }

    public String info() {
        JsonWriter w = new JsonWriter(256);
        w.beginObject().field("type", "viewer").field("state", state).field("chapter", chapter)
                .field("speed", speed).field("paused", paused).field("living", living);
        w.field("chapters", s.chapters.size());
        w.endObject();
        return w.toString();
    }

    /**
     * Подписка без гонок: снапшот отправляется и подписчик регистрируется под замком города,
     * поэтому следующий тик гарантированно придёт после снапшота.
     */
    public void subscribe(java.util.function.Consumer<String> send, Runnable register) {
        synchronized (lock) {
            if (city == null) {
                initCity();
            }
            send.accept(CityViewJson.snapshot(city, "snapshot"));
            register.run();
        }
    }

    /** Полный снапшот для нового подписчика. */
    public String snapshot() {
        synchronized (lock) {
            if (city == null) {
                initCity();
            }
            return CityViewJson.snapshot(city, "snapshot");
        }
    }

    public String inspect(int x, int y) {
        synchronized (lock) {
            if (city == null) {
                return "{\"error\":\"город ещё не загружен\"}";
            }
            return CityViewJson.inspect(city, x, y);
        }
    }

    public byte[] saveState() {
        synchronized (lock) {
            return city == null ? null : CityState.save(city);
        }
    }

    /** Смена генома живого города (после современной эпохи). */
    public boolean applyGenome(double[] genes) {
        synchronized (lock) {
            if (city == null || !living) {
                return false;
            }
            city.setGenome(genes);
            return true;
        }
    }

    /** Загрузить сохранённый город в просмотр: он сразу живёт без эволюции. */
    void load(City loaded) {
        synchronized (lock) {
            city = loaded;
            city.setTrackChanges(true);
            living = true;
            chapter = Math.max(0, s.chapters.size() - 1);
            state = "living";
        }
        m.broadcast(s.id, snapshot());
        announce();
    }
}
