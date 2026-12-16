package ru.citysim.api.core;

import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import ru.citysim.evolution.Control;
import ru.citysim.evolution.EvolutionEngine;
import ru.citysim.model.catalog.Catalog;

/** Запуск в памяти сервера: конфигурация, история, ход эволюции и живой просмотр. */
public final class RunSession {
    final long id;
    final RunConfig config;
    final Catalog catalog;
    final long createdAt;
    volatile RunStatus status;
    volatile String message;
    final List<Chapter> chapters = new CopyOnWriteArrayList<>();
    final List<GenerationRecord> generations = new CopyOnWriteArrayList<>();
    volatile int epoch;
    volatile int attempt;
    volatile int generation;
    volatile double bestFitness = Double.NaN;
    volatile Control control = new Control();
    volatile EvolutionEngine engine;
    volatile Thread driver;
    final LiveViewer viewer;

    RunSession(long id, RunConfig config, Catalog catalog, RunStatus status, long createdAt, RunManager manager) {
        this.id = id;
        this.config = config;
        this.catalog = catalog;
        this.status = status;
        this.createdAt = createdAt;
        this.viewer = new LiveViewer(this, manager);
    }

    public long id() {
        return id;
    }

    public RunConfig config() {
        return config;
    }

    public RunStatus status() {
        return status;
    }

    public List<Chapter> chapters() {
        return chapters;
    }

    public List<GenerationRecord> generations() {
        return generations;
    }

    public LiveViewer viewer() {
        return viewer;
    }

    public boolean evolving() {
        Thread t = driver;
        return t != null && t.isAlive();
    }
}
