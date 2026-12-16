package ru.citysim.api.core;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import ru.citysim.evolution.Control;
import ru.citysim.evolution.EvolutionEngine;
import ru.citysim.evolution.Genome;
import ru.citysim.model.catalog.Catalog;
import ru.citysim.model.json.JsonWriter;
import ru.citysim.simulation.City;
import ru.citysim.simulation.CityEvent;
import ru.citysim.simulation.CityState;
import ru.citysim.simulation.GenomeSchema;

/**
 * Управляет запусками: создание, старт, пауза, остановка, правка генома, форк, просмотр.
 * Эволюция идёт в отдельном потоке запуска (оценка — в его пуле), просмотр — в своём потоке,
 * поэтому REST и WebSocket никогда не блокируются симуляцией.
 */
public final class RunManager {

    private final Catalog catalog;
    private final RunStore store;
    private volatile Broadcaster broadcaster = Broadcaster.NONE;
    private volatile MetricsSink metrics = MetricsSink.NONE;
    private final Map<Long, RunSession> sessions = new ConcurrentHashMap<>();

    public RunManager(Catalog catalog, RunStore store) {
        this.catalog = catalog;
        this.store = store;
        for (RunInfo r : store.listRuns()) {
            if (r.status() == RunStatus.RUNNING || r.status() == RunStatus.PAUSED || r.status() == RunStatus.LIVING) {
                store.updateRun(r.id(), RunStatus.INTERRUPTED, r.epoch(),
                        "Сервер перезапускался — запуск можно продолжить с последней пройденной эпохи");
            }
        }
    }

    public void setBroadcaster(Broadcaster b) {
        broadcaster = b == null ? Broadcaster.NONE : b;
    }

    public void setMetrics(MetricsSink sink) {
        metrics = sink == null ? MetricsSink.NONE : sink;
    }

    public Catalog catalog() {
        return catalog;
    }

    public RunStore store() {
        return store;
    }

    MetricsSink metrics() {
        return metrics;
    }

    void broadcast(long runId, String json) {
        try {
            broadcaster.send(runId, json);
        } catch (RuntimeException ignored) {
            // Подписчик отвалился — это не повод ронять симуляцию.
        }
    }

    // ------------------------------------------------------------------ Запуски

    public RunSession create(RunConfig config) {
        RunConfig cfg = config.copy();
        long id = store.createRun(cfg, RunStatus.CREATED);
        RunSession s = new RunSession(id, cfg, catalog, RunStatus.CREATED, System.currentTimeMillis(), this);
        sessions.put(id, s);
        return s;
    }

    /** Сессия запуска; для старых запусков поднимается из хранилища (история, поколения). */
    public Optional<RunSession> session(long id) {
        RunSession s = sessions.get(id);
        if (s != null) {
            return Optional.of(s);
        }
        Optional<RunInfo> info = store.getRun(id);
        if (info.isEmpty()) {
            return Optional.empty();
        }
        RunInfo r = info.get();
        RunSession loaded = new RunSession(id, r.config(), catalog, r.status(), r.createdAt(), this);
        loaded.message = r.message();
        loaded.chapters.addAll(store.chapters(id));
        loaded.generations.addAll(store.generations(id));
        loaded.epoch = r.epoch();
        RunSession prev = sessions.putIfAbsent(id, loaded);
        return Optional.of(prev != null ? prev : loaded);
    }

    public RunSession require(long id) {
        return session(id).orElseThrow(() -> new NotFoundException("Запуск " + id + " не найден"));
    }

    public List<RunInfo> list() {
        List<RunInfo> result = new ArrayList<>();
        for (RunInfo r : store.listRuns()) {
            RunSession s = sessions.get(r.id());
            if (s != null) {
                result.add(new RunInfo(r.id(), r.name(), r.config(), s.status, s.epoch, r.createdAt(),
                        r.updatedAt(), s.message));
            } else {
                result.add(r);
            }
        }
        return result;
    }

    public synchronized RunSession start(long id) {
        RunSession s = require(id);
        if (s.evolving()) {
            if (s.status == RunStatus.PAUSED) {
                resume(id);
            }
            return s;
        }
        if (s.status == RunStatus.LIVING) {
            s.viewer.ensureStarted();
            return s;
        }
        s.control = new Control();
        setStatus(s, RunStatus.RUNNING, "Эволюция идёт");
        Thread t = new Thread(new EvolutionDriver(s, this), "evolution-" + id);
        t.setDaemon(true);
        s.driver = t;
        t.start();
        s.viewer.ensureStarted();
        return s;
    }

    public RunSession pause(long id) {
        RunSession s = require(id);
        if (s.evolving()) {
            s.control.pause();
            setStatus(s, RunStatus.PAUSED, "Пауза");
        }
        s.viewer.setPaused(true);
        return s;
    }

    public RunSession resume(long id) {
        RunSession s = require(id);
        if (s.evolving()) {
            s.control.resume();
            setStatus(s, RunStatus.RUNNING, "Эволюция идёт");
        }
        s.viewer.setPaused(false);
        s.viewer.ensureStarted();
        return s;
    }

    public RunSession stop(long id) {
        RunSession s = require(id);
        s.control.cancel();
        Thread t = s.driver;
        if (t != null) {
            try {
                t.join(5000);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        }
        if (s.status == RunStatus.RUNNING || s.status == RunStatus.PAUSED || s.status == RunStatus.CREATED) {
            setStatus(s, RunStatus.STOPPED, "Остановлен пользователем");
        }
        s.viewer.setPaused(true);
        return s;
    }

    public void delete(long id) {
        RunSession s = sessions.remove(id);
        if (s != null) {
            s.control.cancel();
            s.viewer.stop();
        }
        store.deleteRun(id);
    }

    public void setSpeed(long id, double ticksPerSecond) {
        require(id).viewer.setSpeed(ticksPerSecond);
    }

    /** Подписчик подключился: отдаём снапшот, регистрируем и запускаем просмотр. */
    public void subscribe(long id, java.util.function.Consumer<String> send, Runnable register) {
        RunSession s = require(id);
        s.viewer.subscribe(send, register);
        s.viewer.ensureStarted();
    }

    public void shutdown() {
        for (RunSession s : sessions.values()) {
            s.control.cancel();
            s.viewer.stop();
        }
    }

    // ------------------------------------------------------------------ Геном

    public record GenomeResult(String mode, String message, long runId, long genomeId) { }

    /**
     * Правка генома игроком.
     * inject — добавить в популяцию текущей эпохи; fork — новый запуск с этим геномом-основателем;
     * live — сменить стратегию живого города (после современной эпохи).
     */
    public GenomeResult applyGenome(long id, double[] raw, String mode) {
        RunSession s = require(id);
        double[] genes = GenomeSchema.normalize(raw);
        long gid = store.saveGenome(new GenomeRecord(0, id, s.epoch, s.attempt, s.generation, "edited", genes,
                Double.NaN, System.currentTimeMillis()));
        switch (mode == null ? "inject" : mode) {
            case "fork" -> {
                RunConfig cfg = s.config.copy();
                cfg.founder = genes;
                cfg.parentRunId = id;
                cfg.name = (s.config.name + " · форк").substring(0, Math.min(80, s.config.name.length() + 7));
                RunSession fork = create(cfg);
                start(fork.id);
                return new GenomeResult("fork", "Создан новый запуск с вашим геномом", fork.id, gid);
            }
            case "live" -> {
                boolean ok = s.viewer.applyGenome(genes);
                if (ok) {
                    evolutionEvent(s, s.epoch, "edited", "игрок изменил стратегию живого города", 1);
                }
                return new GenomeResult("live", ok ? "Стратегия живого города изменена"
                        : "Живой город появится после современной эпохи", id, gid);
            }
            default -> {
                EvolutionEngine engine = s.engine;
                if (engine == null) {
                    return new GenomeResult("inject", "Эволюция сейчас не идёт: запустите её или создайте форк", id, gid);
                }
                engine.inject(new Genome(genes));
                evolutionEvent(s, s.epoch, "edited", "игрок добавил свой геном в популяцию", 1);
                return new GenomeResult("inject", "Геном попадёт в следующее поколение", id, gid);
            }
        }
    }

    // ------------------------------------------------------------------ Состояние

    public byte[] saveLiveState(long id) {
        return require(id).viewer.saveState();
    }

    /** Загружает сохранённый город как новый запуск без эволюции: город сразу живёт. */
    public RunSession importState(byte[] data, String name) {
        RunConfig cfg = new RunConfig();
        City city;
        try {
            city = CityState.load(data, catalog, cfg.simulation());
        } catch (RuntimeException e) {
            throw new IllegalArgumentException("Файл не похож на сохранение города: " + e.getMessage(), e);
        }
        cfg.width = city.map().w;
        cfg.height = city.map().h;
        cfg.name = name == null || name.isBlank() ? "Загруженный город" : name;
        cfg.validated();
        RunSession s = create(cfg);
        store.saveState(s.id, IMPORTED_STATE, city.tick(), data);
        setStatus(s, RunStatus.LIVING, "Загружен из файла состояния");
        s.epoch = city.epoch().ordinal();
        s.viewer.ensureStarted();
        s.viewer.load(city);
        return s;
    }

    /** Номер «эпохи» для состояния, загруженного пользователем из файла. */
    static final int IMPORTED_STATE = -1;

    /** Город, с которого начинается просмотр: загруженный из файла или стартовый мир. */
    City initialCity(RunSession s) {
        Optional<byte[]> imported = store.state(s.id, IMPORTED_STATE);
        if (imported.isPresent()) {
            return CityState.load(imported.get(), catalog, s.config.simulation());
        }
        return Story.begin(s.config, catalog);
    }

    boolean isImported(RunSession s) {
        return store.state(s.id, IMPORTED_STATE).isPresent();
    }

    // ------------------------------------------------------------------ Внутреннее

    void setStatus(RunSession s, RunStatus status, String message) {
        s.status = status;
        s.message = message;
        store.updateRun(s.id, status, s.epoch, message);
        JsonWriter w = new JsonWriter(256);
        w.beginObject().field("type", "status").field("status", status.name()).field("title", status.title)
                .field("message", message).field("epoch", s.epoch).endObject();
        broadcast(s.id, w.toString());
    }

    void evolutionEvent(RunSession s, int epoch, String type, String text, int severity) {
        int tick = s.chapters.isEmpty() ? 0 : s.chapters.get(s.chapters.size() - 1).endTick();
        StoredEvent e = new StoredEvent(tick, epoch, type, "Эволюция: " + text, -1, -1, severity, "evolution");
        store.saveEvents(s.id, List.of(e));
        JsonWriter w = new JsonWriter(256);
        w.beginObject().field("type", "log").name("event");
        RunJson.event(w, e);
        w.endObject();
        broadcast(s.id, w.toString());
    }

    /** Ошибка «не найдено» для REST-слоя. */
    public static final class NotFoundException extends RuntimeException {
        private static final long serialVersionUID = 1L;

        public NotFoundException(String message) {
            super(message);
        }
    }

    static String date(int tick) {
        return CityEvent.date(tick);
    }
}
