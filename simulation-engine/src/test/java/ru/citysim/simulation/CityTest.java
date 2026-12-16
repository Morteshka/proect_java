package ru.citysim.simulation;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;
import ru.citysim.model.Epoch;
import ru.citysim.model.catalog.Catalog;

class CityTest {

    private static final Catalog CAT = Catalog.defaults();
    private static final SimSettings SETTINGS = new SimSettings(15_000, 48, 300);

    private static City city(int size, long seed) {
        return CityFactory.create(CAT, SETTINGS, size, size, seed, GenomeSchema.defaults());
    }

    private static void run(City c, int months) {
        for (int k = 0; k < months; k++) {
            c.step();
            if (c.thresholdReached() && !c.epoch().isLast()) {
                c.advanceEpoch(c.epoch().next());
            }
        }
    }

    @Test
    void mapsHaveDifferentBlockShapesAndKeepThemAfterLoading() {
        var shapes = new java.util.HashSet<Integer>();
        for (int seed = 0; seed < 24; seed++) {
            City c = city(48, seed);
            int sx = Planner.spacing(c, true), sy = Planner.spacing(c, false);
            shapes.add(Integer.compare(sx, sy));
            City restored = CityState.load(CityState.save(c), CAT, SETTINGS);
            assertEquals(sx, Planner.spacing(restored, true));
            assertEquals(sy, Planner.spacing(restored, false));
        }
        assertEquals(3, shapes.size());
    }

    @Test
    void fillingGapIsPreferredToStartingAnotherRow() {
        City c = city(48, 42);
        for (int x = 1; x <= 6; x++) c.setRoad(c.map.idx(x, 2), 1);
        c.addBuilding(CAT.type("hut"), 2, 3, true);
        c.addBuilding(CAT.type("hut"), 4, 3, true);
        assertTrue(Planner.frontage(c, 3, 3) > Planner.frontage(c, 5, 3));
        assertTrue(Planner.frontage(c, 5, 3) > Planner.frontage(c, 6, 3));
    }

    @Test
    void sameSeedGivesSameCity() {
        City a = city(48, 5);
        City b = city(48, 5);
        run(a, 120);
        run(b, 120);
        assertArrayEquals(CityState.save(a), CityState.save(b));
    }

    @Test
    void copyBehavesExactlyLikeOriginal() {
        City a = city(48, 11);
        run(a, 80);
        City b = a.copy();
        run(a, 60);
        run(b, 60);
        assertArrayEquals(CityState.save(a), CityState.save(b));
    }

    @Test
    void savedStateContinuesExactly() {
        City a = city(48, 3);
        run(a, 100);
        City loaded = CityState.load(CityState.save(a), CAT, SETTINGS);
        run(a, 50);
        run(loaded, 50);
        assertArrayEquals(CityState.save(a), CityState.save(loaded));
    }

    @Test
    void defaultStrategySurvivesPrimitiveEpoch() {
        City c = city(64, 42);
        for (int m = 0; m < 300 && !c.thresholdReached(); m++) {
            c.step();
        }
        assertFalse(c.failed(), "город не должен вымирать");
        assertTrue(c.thresholdReached(), "стандартная стратегия берёт порог первобытной эпохи");
        assertTrue(c.population() >= CAT.epoch(Epoch.PRIMITIVE).minPopulation);
    }

    @Test
    void epochAdvanceSchedulesGradualUpgrades() {
        City c = city(64, 42);
        while (!c.thresholdReached()) {
            c.step();
        }
        c.advanceEpoch(Epoch.MEDIEVAL);
        long scheduled = c.buildings().stream().filter(b -> b.upgradeAt > c.tick()).map(b -> b.upgradeAt).distinct().count();
        assertTrue(scheduled > 3, "апгрейды распределены по разным месяцам, а не все сразу");
        run(c, SETTINGS.upgradeWindow() * 2);
        assertTrue(c.buildings().stream().anyMatch(b -> CAT.type(b.type).epoch == Epoch.MEDIEVAL));
    }

    /** Требование ТЗ: шаг симуляции города 50×50 — не более 100 мс. */
    @Test
    void tickOf50x50CityIsFast() {
        City c = city(50, 9);
        run(c, 360);
        long t0 = System.nanoTime();
        int n = 60;
        run(c, n);
        double ms = (System.nanoTime() - t0) / 1e6 / n;
        assertTrue(ms < 100, "среднее время тика " + ms + " мс");
    }

    @Test
    void fitnessRewardsReachingThreshold() {
        City start = city(48, 21);
        Fitness.Result r = EpochRun.evaluate(start, GenomeSchema.defaults(), 1, null);
        assertTrue(r.reached());
        assertTrue(r.fitness() > 1.0);
        assertEquals(Fitness.TERMS.length, r.terms().length);
    }

    @Test
    void industrialCityBuildsHighwayConnectedOnlyByExits() {
        City c = city(64, 3);
        for (int m = 0; m < 420 && c.hwAxis < 0; m++) {
            run(c, 1);
        }
        assertTrue(c.hwAxis >= 0, "к индустриальной эпохе город прокладывает магистраль");
        run(c, 1);
        ru.citysim.model.world.CityMap map = c.map;
        int exits = 0;
        for (int i = 0; i < map.size(); i++) {
            byte k = map.roadKind[i];
            if (k == ru.citysim.model.world.Tiles.RK_EXIT_X || k == ru.citysim.model.world.Tiles.RK_EXIT_Y) {
                exits++;
            }
            if (k == ru.citysim.model.world.Tiles.RK_HIGHWAY_X || k == ru.citysim.model.world.Tiles.RK_HIGHWAY_Y) {
                int v = c.roads.nodeOfTile[i];
                // у клетки трассы нет боковых связей
                int side = k == ru.citysim.model.world.Tiles.RK_HIGHWAY_X ? 1 : 0;
                assertEquals(-1, c.roads.nb[v * 4 + side]);
                assertEquals(-1, c.roads.nb[v * 4 + side + 2]);
            }
        }
        assertTrue(exits > 0, "с магистрали есть съезды в город");
        for (ru.citysim.model.world.Building b : c.buildings) {
            if (b.entrance >= 0) {
                assertFalse(ru.citysim.model.world.Tiles.highway(map.roadKind[b.entrance]), "к зданию не подъезжают с магистрали");
            }
        }
    }
}
