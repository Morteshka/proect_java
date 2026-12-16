package ru.citysim.simulation;

import ru.citysim.model.Category;
import ru.citysim.model.Epoch;
import ru.citysim.model.Rng;
import ru.citysim.model.catalog.BuildingType;
import ru.citysim.model.catalog.Catalog;
import ru.citysim.model.world.Agents;
import ru.citysim.model.world.Building;
import ru.citysim.model.world.CityMap;
import ru.citysim.model.world.TerrainGenerator;
import ru.citysim.model.world.Tiles;

/** Создаёт новый мир: рельеф по seed и первобытную стоянку у костра. */
public final class CityFactory {

    public static final int START_PEOPLE = 26;

    private CityFactory() { }

    public static City create(Catalog catalog, SimSettings settings, int w, int h, long seed, double[] genes) {
        CityMap map = new CityMap(w, h);
        TerrainGenerator.Start start = TerrainGenerator.generate(map, seed);
        int cx = start.x();
        int cy = start.y();
        City c = new City(catalog, settings, map, new Agents(256), cx, cy, cx - 1, cy - 1, Epoch.PRIMITIVE,
                Rng.mix(seed, 0xC17EL), genes);
        for (int x = cx - 3; x <= cx + 4; x++) {
            int i = map.idx(x, c.gridY);
            if (map.terrain[i] != Tiles.WATER) {
                c.setRoad(i, 1);
            }
        }
        for (int y = cy - 3; y <= cy + 4; y++) {
            int i = map.idx(c.gridX, y);
            if (map.terrain[i] != Tiles.WATER) {
                c.setRoad(i, 1);
            }
        }
        c.roads.rebuild();
        c.districts.recompute(c.roads);
        c.networkDirty = false;

        c.addBuilding(catalog.type("fire_pit"), cx, cy, true);
        BuildingType hut = catalog.typeFor(Category.HOUSING, Epoch.PRIMITIVE);
        Building[] huts = new Building[6];
        for (int k = 0; k < huts.length; k++) {
            int[] site = Planner.findSite(c, hut);
            if (site != null) {
                huts[k] = c.addBuilding(hut, site[0], site[1], true);
            }
        }
        int[] foodSite = Planner.findSite(c, catalog.typeFor(Category.FOOD, Epoch.PRIMITIVE));
        if (foodSite != null) {
            c.addBuilding(catalog.typeFor(Category.FOOD, Epoch.PRIMITIVE), foodSite[0], foodSite[1], true);
        }
        Rng rng = c.rng;
        for (int k = 0; k < START_PEOPLE; k++) {
            int age;
            if (k < 7) {
                age = rng.range(1, 12) * 12;
            } else if (k < 22) {
                age = rng.range(16, 38) * 12;
            } else {
                age = rng.range(42, 52) * 12;
            }
            Building home = huts[k % huts.length];
            int id = home != null ? home.id : -1;
            c.agents.spawn(age + rng.nextInt(12), k % 2 == 0, id, 0.6f);
            if (home != null) {
                home.residents++;
            }
        }
        c.food = 220;
        c.materials = 70;
        c.money = 0;
        c.avgHappiness = 0.6;
        c.networkDirty = true;
        c.rebuildCategoryLists();
        c.stats.reset(c);
        c.event("found", "разожгли костёр вождя: основана стоянка из " + START_PEOPLE + " человек", cx, cy, 2);
        return c;
    }
}
