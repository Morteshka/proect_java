package ru.citysim.model;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import ru.citysim.model.catalog.BuildingType;
import ru.citysim.model.catalog.Catalog;
import ru.citysim.model.json.Json;
import ru.citysim.model.world.CityMap;
import ru.citysim.model.world.RoadNetwork;
import ru.citysim.model.world.TerrainGenerator;
import ru.citysim.model.world.Tiles;

class ModelTest {

    @Test
    void jsonRoundTrip() {
        String src = "{\"a\":1,\"b\":[1.5,true,null,\"т\\\"екст\"],\"c\":{\"d\":-3}}";
        Map<String, Object> m = Json.obj(Json.parse(src));
        assertEquals(1L, m.get("a"));
        List<Object> b = Json.arr(m.get("b"));
        assertEquals(1.5, b.get(0));
        assertEquals("т\"екст", b.get(3));
        assertEquals(src, Json.write(m));
    }

    @Test
    void catalogHasEveryEpochAndConsistentUpgradeChains() {
        Catalog c = Catalog.defaults();
        for (Epoch e : Epoch.values()) {
            assertNotNull(c.epoch(e));
            assertNotNull(c.typeFor(Category.HOUSING, e), "жильё в эпохе " + e);
            int count = 0;
            for (BuildingType t : c.types()) {
                if (t.epoch == e && !t.isVariant()) {
                    count++;
                }
            }
            // Внешние варианты (другая модель того же здания) в счёт типов не входят
            int transport = e == Epoch.INDUSTRIAL ? 2 : e == Epoch.POST_INDUSTRIAL ? 1 : 0;
            assertTrue(count >= 10 + transport && count <= 15 + transport, "Число типов зданий в эпохе " + e + ": " + count);
            assertTrue(c.variants(c.typeFor(Category.HOUSING, e)).size() >= 2, "у жилья эпохи " + e + " есть варианты");
        }
        for (BuildingType t : c.types()) {
            if (t.upgradeIndex() >= 0) {
                BuildingType u = c.type(t.upgradeIndex());
                assertEquals(t.w, u.w);
                assertEquals(t.category, u.category);
                assertEquals(t.epoch.ordinal() + 1, u.epoch.ordinal(), "апгрейд на следующую эпоху: " + t.id);
            }
        }
        assertEquals(5, c.maxRoadLevel());
    }

    @Test
    void terrainIsDeterministic() {
        CityMap a = new CityMap(40, 40);
        CityMap b = new CityMap(40, 40);
        TerrainGenerator.Start sa = TerrainGenerator.generate(a, 7);
        TerrainGenerator.Start sb = TerrainGenerator.generate(b, 7);
        assertEquals(sa, sb);
        assertArrayEquals(a.terrain, b.terrain);
        assertArrayEquals(a.resource, b.resource);
        assertTrue(a.terrain[a.idx(sa.x(), sa.y())] != Tiles.WATER);
    }

    @Test
    void dijkstraFindsShortestPathAroundGap() {
        CityMap m = new CityMap(16, 16);
        // Буква «П»: из (0,0) в (4,0) — только в обход через нижнюю перекладину.
        for (int y = 0; y <= 4; y++) {
            m.road[m.idx(0, y)] = 1;
            m.road[m.idx(4, y)] = 1;
        }
        for (int x = 0; x <= 4; x++) {
            m.road[m.idx(x, 4)] = 1;
        }
        RoadNetwork r = new RoadNetwork(m);
        float[] cost = new float[r.n];
        java.util.Arrays.fill(cost, 1f);
        r.dijkstra(r.nodeOfTile[m.idx(0, 0)], cost);
        assertEquals(12f, r.dist[r.nodeOfTile[m.idx(4, 0)]], 1e-6);
        assertEquals(r.n, r.orderLen);
    }

    @Test
    void rngIsReproducible() {
        Rng a = new Rng(99);
        Rng b = new Rng(99);
        for (int i = 0; i < 100; i++) {
            assertEquals(a.nextLong(), b.nextLong());
        }
        Rng c = a.copy();
        assertEquals(a.nextDouble(), c.nextDouble());
    }
}
