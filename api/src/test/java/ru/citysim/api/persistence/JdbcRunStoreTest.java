package ru.citysim.api.persistence;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import ru.citysim.api.core.Chapter;
import ru.citysim.api.core.GenerationRecord;
import ru.citysim.api.core.GenomeRecord;
import ru.citysim.api.core.RunConfig;
import ru.citysim.api.core.RunStatus;
import ru.citysim.api.core.StoredEvent;

/** Интеграционный тест хранилища на настоящем PostgreSQL (Testcontainers). Без Docker пропускается. */
@Testcontainers(disabledWithoutDocker = true)
class JdbcRunStoreTest {

    @Container
    static final PostgreSQLContainer<?> PG = new PostgreSQLContainer<>("postgres:16-alpine");

    static JdbcRunStore store;

    @BeforeAll
    static void migrate() {
        Flyway.configure().dataSource(PG.getJdbcUrl(), PG.getUsername(), PG.getPassword()).load().migrate();
        store = new JdbcRunStore(new JdbcTemplate(new DriverManagerDataSource(PG.getJdbcUrl(), PG.getUsername(), PG.getPassword())));
    }

    @Test
    void storesRunHistory() {
        RunConfig cfg = new RunConfig().validated();
        long id = store.createRun(cfg, RunStatus.CREATED);
        store.updateRun(id, RunStatus.RUNNING, 1, "идёт");
        assertEquals(RunStatus.RUNNING, store.getRun(id).orElseThrow().status());

        double[] genes = {0.1, 0.2, 0.3};
        store.saveChapter(id, new Chapter(0, genes, 123L, 3.5, 1, 4, 0, 96, 80));
        assertArrayEquals(genes, store.chapters(id).get(0).genes(), 0);

        store.saveGeneration(id, new GenerationRecord(0, 0, 0, 3.1, 2.9, 2.0, 5, 1, 0.2, 400, genes, 7L, 70, 0.8));
        assertEquals(1, store.generations(id).size());

        long gid = store.saveGenome(new GenomeRecord(0, id, 0, 0, 0, "edited", genes, Double.NaN, 0));
        assertTrue(store.genome(id, gid).isPresent());

        store.saveSnapshot(id, 0, 6, new byte[] {1, 2, 3});
        store.saveSnapshot(id, 0, 12, new byte[] {4});
        assertArrayEquals(new byte[] {1, 2, 3}, store.snapshot(id, 10).orElseThrow());
        assertEquals(2, store.snapshotIndex(id).size());

        store.saveState(id, 0, 96, new byte[] {9, 9});
        assertArrayEquals(new byte[] {9, 9}, store.state(id, 0).orElseThrow());

        store.saveEvents(id, List.of(new StoredEvent(5, 0, "build", "построено", 1, 2, 0, "city")));
        assertEquals(1, store.events(id, 0, 10).size());

        store.saveMetrics(id, List.of(new int[] {0, 1}), List.of("{\"population\":30}"));
        assertTrue(store.metrics(id).get(0).contains("30"));

        store.deleteRun(id);
        assertTrue(store.getRun(id).isEmpty());
    }
}
