package ru.citysim.api.core;

import java.util.List;
import java.util.Optional;

/** Хранилище запусков: PostgreSQL в Spring-слое, память — для тестов и headless. */
public interface RunStore {

    long createRun(RunConfig config, RunStatus status);

    void updateRun(long id, RunStatus status, int epoch, String message);

    List<RunInfo> listRuns();

    Optional<RunInfo> getRun(long id);

    void deleteRun(long id);

    void saveChapter(long runId, Chapter chapter);

    List<Chapter> chapters(long runId);

    void saveGeneration(long runId, GenerationRecord g);

    List<GenerationRecord> generations(long runId);

    long saveGenome(GenomeRecord g);

    List<GenomeRecord> genomes(long runId);

    Optional<GenomeRecord> genome(long runId, long genomeId);

    /** Снапшот для просмотра (JSON, сжатый gzip). */
    void saveSnapshot(long runId, int epoch, int tick, byte[] gzJson);

    /** Пары [эпоха, месяц] сохранённых снапшотов по возрастанию месяца. */
    List<int[]> snapshotIndex(long runId);

    Optional<byte[]> snapshot(long runId, int tick);

    /** Полное состояние города (бинарный снапшот CityState) на конец эпохи. */
    void saveState(long runId, int epoch, int tick, byte[] state);

    Optional<byte[]> state(long runId, int epoch);

    void saveEvents(long runId, List<StoredEvent> events);

    List<StoredEvent> events(long runId, int fromTick, int limit);

    /** Показатели месяца истории чемпионов (JSON одной строки MetricSample). */
    void saveMetrics(long runId, List<int[]> ticks, List<String> json);

    /** JSON-объекты показателей по возрастанию месяца. */
    List<String> metrics(long runId);
}
