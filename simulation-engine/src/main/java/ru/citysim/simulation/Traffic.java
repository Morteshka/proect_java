package ru.citysim.simulation;

import java.util.Arrays;
import ru.citysim.model.catalog.RoadSpec;
import ru.citysim.model.world.CityMap;
import ru.citysim.model.world.Districts;
import ru.citysim.model.world.RoadNetwork;
import ru.citysim.model.world.Tiles;

/**
 * Загрузка дорог и время в пути. Для каждого квартала — одна Дейкстра по текущим (загруженным)
 * временам проезда; по дереву кратчайших путей поездки квартала раскладываются на клетки дорог.
 * Время проезда клетки: t = t0 · (1 + 0.15 · (v / c)^4) — формула BPR.
 */
final class Traffic {

    static final double BPR_ALPHA = 0.15;
    static final double BPR_BETA = 4;

    private Traffic() { }

    /**
     * @param timesOnly только пересчитать времена в пути (без раскладки новых поездок)
     */
    static void run(City c, boolean timesOnly) {
        RoadNetwork r = c.roads;
        CityMap map = c.map;
        Districts ds = c.districts;
        int n = r.n;
        int dc = ds.count;
        // Нехватка парковок: машины стоят у обочин и кружат в поисках места —
        // проезжая часть сужается (асфальт и шире), поток на улицах растёт
        double deficit = parkingDeficit(c);
        float[] cost = new float[n];
        for (int v = 0; v < n; v++) {
            int tile = r.tileOfNode[v];
            RoadSpec spec = c.catalog.road(map.road[tile]);
            double vc = c.load[tile] / capacity(c, tile, deficit);
            c.congestion[tile] = (float) vc;
            double t0 = Tiles.highway(map.roadKind[tile]) ? spec.minutesPerTile / Highways.SPEED : spec.minutesPerTile;
            cost[v] = (float) (t0 * (1 + BPR_ALPHA * Math.pow(vc, BPR_BETA)));
        }
        float[] newLoad = timesOnly ? null : new float[map.size()];
        double[] dem = timesOnly ? null : new double[n];
        Arrays.fill(c.travel, City.INF);
        for (int s = 0; s < dc; s++) {
            int rs = ds.rep[s];
            if (rs < 0) {
                continue;
            }
            r.dijkstra(rs, cost);
            int row = s * dc;
            for (int t = 0; t < dc; t++) {
                int rt = ds.rep[t];
                if (rt >= 0 && r.dist[rt] < RoadNetwork.INF) {
                    c.travel[row + t] = r.dist[rt] + City.INTRA_DISTRICT_MINUTES;
                }
            }
            if (timesOnly) {
                continue;
            }
            boolean any = false;
            for (int t = 0; t < dc; t++) {
                double v = c.od[row + t];
                int rt = ds.rep[t];
                if (v > 0 && rt >= 0 && t != s) {
                    dem[rt] += v;
                    any = true;
                }
            }
            if (!any) {
                continue;
            }
            for (int k = r.orderLen - 1; k >= 0; k--) {
                int u = r.order[k];
                double d = dem[u];
                if (d > 0) {
                    newLoad[r.tileOfNode[u]] += (float) d;
                    int p = r.pred[u];
                    if (p >= 0) {
                        dem[p] += d;
                    }
                    dem[u] = 0;
                }
            }
            for (int t = 0; t < dc; t++) {
                if (ds.rep[t] >= 0) {
                    dem[ds.rep[t]] = 0;
                }
            }
        }
        if (timesOnly) {
            return;
        }
        // Транзит в соседние города идёт по магистрали насквозь
        if (c.hwAxis >= 0) {
            for (int i = 0; i < map.size(); i++) {
                if (map.road[i] > 0 && Tiles.highway(map.roadKind[i])) {
                    newLoad[i] += (float) Highways.transit(c, map.road[i]);
                }
            }
        }
        float search = (float) (1 + 0.3 * deficit);
        double weighted = 0;
        double total = 0;
        for (int i = 0; i < map.size(); i++) {
            if (map.road[i] == 0) {
                c.load[i] = 0;
                c.congestion[i] = 0;
                continue;
            }
            float l = c.load[i] * 0.5f + newLoad[i] * 0.5f * search;
            c.load[i] = l;
            float vc = (float) (l / capacity(c, i, deficit));
            c.congestion[i] = vc;
            if (!Tiles.highway(map.roadKind[i])) {
                // средняя загрузка — по улицам города; транзит по трассе горожан не тормозит
                weighted += l * vc;
                total += l;
            }
        }
        c.avgCongestion = total > 0 ? weighted / total : 0;
    }

    /** Доля машин без места на парковках (0 — мест хватает, 1 — парковок нет). */
    static double parkingDeficit(City c) {
        double cars = Planner.cars(c);
        if (cars <= 15) {
            return 0;
        }
        double cap = 0;
        for (ru.citysim.model.world.Building b : c.byCat[ru.citysim.model.Category.PARKING.ordinal()]) {
            if (b.operating()) {
                cap += c.type(b).capacity;
            }
        }
        return Math.max(0, Math.min(1, (cars - cap) / cars));
    }

    /**
     * Пропускная способность клетки: магистраль шире улицы; на улицах асфальтовых эпох мешают
     * машины у обочин (нехватка парковок) и перекрёстки, а кольцо пропускает лучше светофора.
     */
    static double capacity(City c, int tile, double deficit) {
        CityMap map = c.map;
        int level = map.road[tile];
        RoadSpec spec = c.catalog.road(level);
        byte kind = map.roadKind[tile];
        if (Tiles.highway(kind)) {
            return spec.capacity * (kind == Tiles.RK_HIGHWAY_X || kind == Tiles.RK_HIGHWAY_Y
                    ? Highways.CAPACITY : Highways.EXIT_CAPACITY);
        }
        if (level < 3) {
            return spec.capacity;
        }
        double cap = spec.capacity * (1 - 0.3 * deficit);
        if (map.railAt(tile)) cap *= .88;
        if (kind == Tiles.RK_RAMP) {
            cap = spec.capacity * 1.35;
        } else if (kind == Tiles.RK_ROUNDABOUT) {
            cap *= Highways.ROUNDABOUT_CAPACITY;
        } else {
            int node = c.roads.nodeOfTile[tile];
            if (node >= 0 && Highways.links(c, node) >= 3) {
                cap *= Highways.CROSSING_CAPACITY;
            }
        }
        return cap;
    }
}
