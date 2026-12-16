package ru.citysim.api.persistence;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import ru.citysim.api.core.Chapter;
import ru.citysim.api.core.GenerationRecord;
import ru.citysim.api.core.GenomeRecord;
import ru.citysim.api.core.RunConfig;
import ru.citysim.api.core.RunInfo;
import ru.citysim.api.core.RunStatus;
import ru.citysim.api.core.RunStore;
import ru.citysim.api.core.StoredEvent;
import ru.citysim.model.json.Json;
import ru.citysim.model.json.JsonWriter;

/** Хранилище в PostgreSQL. Схема — в db/migration (Flyway). JSON-поля — jsonb. */
public class JdbcRunStore implements RunStore {

    private final JdbcTemplate jdbc;

    public JdbcRunStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    private static String arr(double[] values) {
        return new JsonWriter(values.length * 20 + 2).array(values).toString();
    }

    private static double[] arr(String json) {
        return json == null ? new double[0] : Json.doubles(Json.parse(json));
    }

    // ------------------------------------------------------------------ run

    @Override
    public long createRun(RunConfig config, RunStatus status) {
        Long id = jdbc.queryForObject(
                "INSERT INTO run(name, config, status, epoch) VALUES (?, ?::jsonb, ?, 0) RETURNING id",
                Long.class, config.name, config.toJson(), status.name());
        jdbc.update("INSERT INTO evolution_config(run_id, params, weights) VALUES (?, ?::jsonb, ?::jsonb)",
                id, config.toJson(), arr(config.weights));
        return id;
    }

    @Override
    public void updateRun(long id, RunStatus status, int epoch, String message) {
        jdbc.update("UPDATE run SET status = ?, epoch = ?, message = ?, updated_at = now() WHERE id = ?",
                status.name(), epoch, message, id);
    }

    private static final RowMapper<RunInfo> RUN = (rs, n) -> new RunInfo(rs.getLong("id"), rs.getString("name"),
            RunConfig.fromJson(rs.getString("config")), RunStatus.valueOf(rs.getString("status")),
            rs.getInt("epoch"), rs.getTimestamp("created_at").getTime(), rs.getTimestamp("updated_at").getTime(),
            rs.getString("message"));

    @Override
    public List<RunInfo> listRuns() {
        return jdbc.query("SELECT * FROM run ORDER BY id DESC", RUN);
    }

    @Override
    public Optional<RunInfo> getRun(long id) {
        return jdbc.query("SELECT * FROM run WHERE id = ?", RUN, id).stream().findFirst();
    }

    @Override
    public void deleteRun(long id) {
        jdbc.update("DELETE FROM run WHERE id = ?", id);
    }

    // ------------------------------------------------------------------ главы (epoch_run)

    @Override
    public void saveChapter(long runId, Chapter c) {
        jdbc.update("INSERT INTO epoch_run(run_id, epoch, genes, seed, fitness, attempts, generations, start_tick, "
                        + "end_tick, population) VALUES (?, ?, ?::jsonb, ?, ?, ?, ?, ?, ?, ?) "
                        + "ON CONFLICT (run_id, epoch) DO UPDATE SET genes = EXCLUDED.genes, seed = EXCLUDED.seed, "
                        + "fitness = EXCLUDED.fitness, attempts = EXCLUDED.attempts, generations = EXCLUDED.generations, "
                        + "start_tick = EXCLUDED.start_tick, end_tick = EXCLUDED.end_tick, population = EXCLUDED.population",
                runId, c.epoch(), arr(c.genes()), c.seed(), c.fitness(), c.attempts(), c.generations(), c.startTick(),
                c.endTick(), c.population());
    }

    @Override
    public List<Chapter> chapters(long runId) {
        return jdbc.query("SELECT * FROM epoch_run WHERE run_id = ? ORDER BY epoch", (rs, n) -> new Chapter(
                rs.getInt("epoch"), arr(rs.getString("genes")), rs.getLong("seed"), rs.getDouble("fitness"),
                rs.getInt("attempts"), rs.getInt("generations"), rs.getInt("start_tick"), rs.getInt("end_tick"),
                rs.getInt("population")), runId);
    }

    // ------------------------------------------------------------------ поколения и геномы

    @Override
    public void saveGeneration(long runId, GenerationRecord g) {
        jdbc.update("INSERT INTO generation(run_id, epoch, attempt, generation, best, average, worst, reached, failed, "
                        + "diversity, millis, best_genes, best_seed, best_population, best_happiness) "
                        + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?, ?, ?)",
                runId, g.epoch(), g.attempt(), g.generation(), g.best(), g.average(), g.worst(), g.reached(),
                g.failed(), g.diversity(), g.millis(), arr(g.bestGenes()), g.bestSeed(), g.bestPopulation(),
                g.bestHappiness());
    }

    @Override
    public List<GenerationRecord> generations(long runId) {
        return jdbc.query("SELECT * FROM generation WHERE run_id = ? ORDER BY id", (rs, n) -> new GenerationRecord(
                rs.getInt("epoch"), rs.getInt("attempt"), rs.getInt("generation"), rs.getDouble("best"),
                rs.getDouble("average"), rs.getDouble("worst"), rs.getInt("reached"), rs.getInt("failed"),
                rs.getDouble("diversity"), rs.getLong("millis"), arr(rs.getString("best_genes")),
                rs.getLong("best_seed"), rs.getDouble("best_population"), rs.getDouble("best_happiness")), runId);
    }

    @Override
    public long saveGenome(GenomeRecord g) {
        Long id = jdbc.queryForObject("INSERT INTO genome(run_id, epoch, attempt, generation, origin, genes, fitness) "
                        + "VALUES (?, ?, ?, ?, ?, ?::jsonb, ?) RETURNING id", Long.class,
                g.runId(), g.epoch(), g.attempt(), g.generation(), g.origin(), arr(g.genes()), g.fitness());
        return id == null ? 0 : id;
    }

    private static final RowMapper<GenomeRecord> GENOME = (rs, n) -> new GenomeRecord(rs.getLong("id"),
            rs.getLong("run_id"), rs.getInt("epoch"), rs.getInt("attempt"), rs.getInt("generation"),
            rs.getString("origin"), arr(rs.getString("genes")), rs.getDouble("fitness"),
            rs.getTimestamp("created_at").getTime());

    @Override
    public List<GenomeRecord> genomes(long runId) {
        return jdbc.query("SELECT * FROM genome WHERE run_id = ? ORDER BY id", GENOME, runId);
    }

    @Override
    public Optional<GenomeRecord> genome(long runId, long genomeId) {
        return jdbc.query("SELECT * FROM genome WHERE run_id = ? AND id = ?", GENOME, runId, genomeId)
                .stream().findFirst();
    }

    // ------------------------------------------------------------------ снапшоты

    @Override
    public void saveSnapshot(long runId, int epoch, int tick, byte[] gzJson) {
        jdbc.update("INSERT INTO city_snapshot(run_id, kind, epoch, tick, data) VALUES (?, 'view', ?, ?, ?) "
                + "ON CONFLICT (run_id, kind, epoch, tick) DO UPDATE SET data = EXCLUDED.data", runId, epoch, tick, gzJson);
    }

    @Override
    public List<int[]> snapshotIndex(long runId) {
        return jdbc.query("SELECT epoch, tick FROM city_snapshot WHERE run_id = ? AND kind = 'view' ORDER BY tick, epoch",
                (rs, n) -> new int[] {rs.getInt(1), rs.getInt(2)}, runId);
    }

    @Override
    public Optional<byte[]> snapshot(long runId, int tick) {
        List<byte[]> r = jdbc.query("SELECT data FROM city_snapshot WHERE run_id = ? AND kind = 'view' AND tick <= ? "
                + "ORDER BY tick DESC, epoch DESC LIMIT 1", (rs, n) -> rs.getBytes(1), runId, tick);
        if (r.isEmpty()) {
            r = jdbc.query("SELECT data FROM city_snapshot WHERE run_id = ? AND kind = 'view' ORDER BY tick LIMIT 1",
                    (rs, n) -> rs.getBytes(1), runId);
        }
        return r.stream().findFirst();
    }

    @Override
    public void saveState(long runId, int epoch, int tick, byte[] state) {
        jdbc.update("INSERT INTO city_snapshot(run_id, kind, epoch, tick, data) VALUES (?, 'state', ?, ?, ?) "
                + "ON CONFLICT (run_id, kind, epoch, tick) DO UPDATE SET data = EXCLUDED.data", runId, epoch, tick, state);
    }

    @Override
    public Optional<byte[]> state(long runId, int epoch) {
        return jdbc.query("SELECT data FROM city_snapshot WHERE run_id = ? AND kind = 'state' AND epoch = ? "
                + "ORDER BY tick DESC LIMIT 1", (rs, n) -> rs.getBytes(1), runId, epoch).stream().findFirst();
    }

    // ------------------------------------------------------------------ журнал и показатели

    @Override
    public void saveEvents(long runId, List<StoredEvent> events) {
        if (events.isEmpty()) {
            return;
        }
        List<Object[]> rows = new ArrayList<>(events.size());
        for (StoredEvent e : events) {
            rows.add(new Object[] {runId, e.tick(), e.epoch(), e.type(), e.text(), e.x(), e.y(), e.severity(), e.source()});
        }
        jdbc.batchUpdate("INSERT INTO event_log(run_id, tick, epoch, type, text, x, y, severity, source) "
                + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", rows);
    }

    @Override
    public List<StoredEvent> events(long runId, int fromTick, int limit) {
        List<StoredEvent> r = jdbc.query("SELECT * FROM (SELECT * FROM event_log WHERE run_id = ? AND tick >= ? "
                + "ORDER BY tick DESC, id DESC LIMIT ?) t ORDER BY tick, id", JdbcRunStore::event, runId, fromTick, limit);
        return r;
    }

    private static StoredEvent event(ResultSet rs, int n) throws SQLException {
        return new StoredEvent(rs.getInt("tick"), rs.getInt("epoch"), rs.getString("type"), rs.getString("text"),
                rs.getInt("x"), rs.getInt("y"), rs.getInt("severity"), rs.getString("source"));
    }

    @Override
    public void saveMetrics(long runId, List<int[]> ticks, List<String> json) {
        List<Object[]> rows = new ArrayList<>(ticks.size());
        for (int k = 0; k < ticks.size(); k++) {
            rows.add(new Object[] {runId, ticks.get(k)[1], ticks.get(k)[0], json.get(k)});
        }
        for (int from = 0; from < rows.size(); from += 500) {
            jdbc.batchUpdate("INSERT INTO metric_sample(run_id, tick, epoch, data) VALUES (?, ?, ?, ?::jsonb) "
                    + "ON CONFLICT (run_id, tick) DO UPDATE SET data = EXCLUDED.data, epoch = EXCLUDED.epoch",
                    rows.subList(from, Math.min(rows.size(), from + 500)));
        }
    }

    @Override
    public List<String> metrics(long runId) {
        return jdbc.query("SELECT data::text FROM metric_sample WHERE run_id = ? ORDER BY tick",
                (rs, n) -> rs.getString(1), runId);
    }
}
