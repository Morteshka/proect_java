package ru.citysim.simulation;

import static org.junit.jupiter.api.Assertions.*;

import java.util.Arrays;
import org.junit.jupiter.api.Test;
import ru.citysim.model.Category;
import ru.citysim.model.Epoch;
import ru.citysim.model.catalog.Catalog;
import ru.citysim.model.world.Building;
import ru.citysim.model.world.Tiles;

class TransitTest {
    private static final Catalog CAT = Catalog.defaults();
    private static final SimSettings SETTINGS = new SimSettings(15000, 48, 300);

    @Test
    void buildFromVillageAndRestoreRoutes() {
        City city = CityFactory.create(CAT, SETTINGS, 48, 48, 1, GenomeSchema.defaults());
        for (int month = 0; month < 900 && !city.failed(); month++) {
            city.step();
            if (city.thresholdReached() && !city.epoch().isLast()) city.advanceEpoch(city.epoch().next());
            if (city.epoch().ordinal() < Epoch.INDUSTRIAL.ordinal()) {
                assertTrue(Transit.lines(city).isEmpty());
                assertEquals(-1, city.map.railAxis);
            }
            if (!Transit.lines(city).isEmpty() && city.map.railAxis >= 0
                    && city.byCat[Category.AIRPORT.ordinal()].stream().anyMatch(b -> b.operating() && b.workers > 0)) break;
        }
        assertFalse(city.failed());
        assertFalse(Transit.lines(city).isEmpty());
        assertEquals(2, city.byCat[Category.RAIL.ordinal()].size());
        assertEquals(1, city.byCat[Category.AIRPORT.ordinal()].size());
        int track = 0, ramps = 0;
        for (int i = 0; i < city.map.size(); i++) {
            if (city.map.railAt(i)) {
                assertFalse(city.map.buildable(i));
                assertEquals(-1, city.map.buildingAt[i]);
                track++;
            }
            if (city.map.roadKind[i] == Tiles.RK_RAMP) {
                assertTrue(city.map.road[i] > 0);
                assertTrue(city.roads.nodeOfTile[i] >= 0);
                ramps++;
            }
        }
        assertEquals(48, track);
        assertTrue(ramps >= 6);
        for (Category category : new Category[]{Category.RAIL, Category.AIRPORT, Category.BUS}) {
            for (Building b : city.byCat[category.ordinal()]) assertTrue(b.entrance >= 0);
        }
        City copy = city.copy();
        City loaded = CityState.load(CityState.save(city), CAT, SETTINGS);
        assertArrayEquals(city.noise, loaded.noise);
        assertEquals(city.map.railLine, loaded.map.railLine);
        for (int i = 0; i < 12; i++) {
            city.step();copy.step();loaded.step();
        }
        assertArrayEquals(CityState.save(city), CityState.save(loaded));
        assertArrayEquals(CityState.save(city), CityState.save(copy));
        assertTrue(CityViewJson.delta(city, true).contains("\"busLines\":[["));
    }

    @Test
    void trafficAndFactoriesAffectHousingAndParks() {
        City c = CityFactory.create(CAT, SETTINGS, 48, 48, 2, GenomeSchema.defaults());
        int i = -1;
        for (int k = 0; k < c.map.size(); k++) if (c.map.road[k] > 0) { i = k; break; }
        assertTrue(i >= 0);
        int d = c.districts.of(i);
        c.map.road[i] = 3;
        Services.run(c);
        float quiet = c.noise[d], air = c.pollution[d];
        c.congestion[i] = 1.5f;
        Services.run(c);
        assertTrue(c.noise[d] > quiet);
        assertTrue(c.pollution[d] > air);
        float traffic = c.noise[d];
        for (int n = 0; n < 2; n++) {
            boolean placed = false;
            for (int k = 0; k < c.map.size(); k++) {
                int x = c.map.x(k), y = c.map.y(k);
                if (d != c.districts.of(k) || !c.map.rectBuildable(x,y,2,2)) continue;
                Building b = c.addBuilding(CAT.type(n == 0 ? "plant" : "public_garden"), x, y, true);
                b.workers = c.type(b).jobs;
                placed = true;
                break;
            }
            assertTrue(placed);
            float prior = c.noise[d];
            Services.run(c);
            if (n == 0) assertTrue(c.noise[d] > traffic);
            else assertTrue(c.noise[d] < prior);
        }
        for (float v : c.noise) assertTrue(v >= 0 && v <= 1);
    }

    @Test
    void oldGenesKeepTheirIndices() {
        double[] legacy = new double[34];
        Arrays.fill(legacy, .28);
        Strategy s = new Strategy(legacy);
        assertArrayEquals(legacy, Arrays.copyOf(s.genes, 34));
        assertEquals(37, s.genes.length);
        for (Category kind : new Category[]{Category.BUS, Category.RAIL, Category.AIRPORT})
            assertEquals(1, s.priority[kind.ordinal()]);
    }
}
