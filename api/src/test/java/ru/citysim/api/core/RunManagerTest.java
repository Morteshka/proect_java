package ru.citysim.api.core;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;
import ru.citysim.model.catalog.Catalog;
import ru.citysim.simulation.City;
import ru.citysim.simulation.CityState;
import ru.citysim.simulation.EpochRun;

class RunManagerTest {

    private static RunConfig small() {
        RunConfig c = new RunConfig();
        c.name = "тест";
        c.width = 40;
        c.height = 40;
        c.seed = 4;
        c.populationSize = 6;
        c.minGenerations = 2;
        c.maxGenerations = 4;
        c.threads = 2;
        return c.validated();
    }

    @Test
    void configJsonRoundTripAndValidation() {
        RunConfig c = RunConfig.fromJson("{\"width\":500,\"populationSize\":2,\"selection\":\"roulette\",\"weights\":[1,2,3,4,5,6]}");
        assertEquals(150, c.width);
        assertEquals(4, c.populationSize);
        assertEquals("ROULETTE", c.selection.name());
        RunConfig back = RunConfig.fromJson(c.toJson());
        assertEquals(c.toJson(), back.toJson());
    }

    @Test
    void evolutionPassesAllEpochsAndStoryIsReproducible() throws Exception {
        RunManager m = new RunManager(Catalog.defaults(), new InMemoryRunStore());
        RunSession s = ExperimentCli.run(m, small(), false);
        assertEquals(RunStatus.LIVING, s.status());
        assertEquals(5, s.chapters().size());
        assertFalse(m.store().snapshotIndex(s.id()).isEmpty());
        assertFalse(m.store().metrics(s.id()).isEmpty());
        // История воспроизводится: город после глав совпадает с сохранённым состоянием чемпиона.
        City rebuilt = Story.rebuild(s.config(), m.catalog(), s.chapters().subList(0, 2));
        byte[] stored = m.store().state(s.id(), 1).orElseThrow();
        City champion = CityState.load(stored, m.catalog(), s.config().simulation());
        assertEquals(champion.tick(), rebuilt.tick());
        assertEquals(champion.population(), rebuilt.population());
        // Чемпион, проигранный заново с тем же seed, даёт ту же приспособленность.
        Chapter first = s.chapters().get(0);
        City begin = Story.begin(s.config(), m.catalog());
        double f = EpochRun.evaluate(begin, first.genes(), first.seed(), s.config().weights).fitness();
        assertEquals(first.fitness(), f, 1e-9);
    }

    @Test
    void savedCityCanBeImportedAsLivingRun() throws Exception {
        RunManager m = new RunManager(Catalog.defaults(), new InMemoryRunStore());
        City c = Story.begin(small(), m.catalog());
        for (int k = 0; k < 30; k++) {
            c.step();
        }
        byte[] data = CityState.save(c);
        RunSession s = m.importState(data, "из файла");
        assertEquals(RunStatus.LIVING, s.status());
        Thread.sleep(300);
        assertArrayEquals(data, m.store().state(s.id(), RunManager.IMPORTED_STATE).orElseThrow());
        assertTrue(s.viewer().snapshot().contains("\"type\":\"snapshot\""));
        m.shutdown();
    }
}
