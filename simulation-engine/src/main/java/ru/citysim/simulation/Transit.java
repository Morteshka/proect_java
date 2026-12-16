package ru.citysim.simulation;

import java.util.ArrayList;
import java.util.List;
import ru.citysim.model.Category;
import ru.citysim.model.Epoch;
import ru.citysim.model.catalog.BuildingType;
import ru.citysim.model.catalog.RoadSpec;
import ru.citysim.model.world.Building;
import ru.citysim.model.world.CityMap;
import ru.citysim.model.world.Tiles;

/** Транспортные проекты с подъездами к действующим улицам. Все координаты в клетках. */
final class Transit {
    private Transit() { }

    record Site(int x, int y, int street, int step, int length) { }
    record Line(Building depot, Building home, Building destination) { }
    record Corridor(int axis, int line, Site a, Site b, double score) { }

    static void plan(City c) {
        if (c.failed || c.tick % 6 != 0 || c.epoch.ordinal() < Epoch.INDUSTRIAL.ordinal()
                || c.population() < 100 || c.roads.n == 0) return;
        for (Category kind : List.of(Category.BUS, Category.RAIL, Category.AIRPORT)) {
            BuildingType t = c.catalog.typeFor(kind, c.epoch);
            if (t == null || !Planner.sustainable(c, t)) continue;
            int built = c.byCat[kind.ordinal()].size();
            if (kind == Category.RAIL ? c.map.railAxis >= 0 : kind == Category.AIRPORT ? built > 0 : built >= 3) continue;
            double scale = kind == Category.RAIL ? 360 : kind == Category.AIRPORT ? 540 : 170 + 640 * built;
            double demand = c.population() * (.55 + .45 * c.strategy.priority[kind.ordinal()]);
            if (kind != Category.AIRPORT) demand *= 1 + Math.min(.6, c.avgCongestion);
            if (demand < scale || !Planner.affordable(c, t.costMaterials, t.costMoney, true)) continue;
            List<Site> options = sites(c, t, kind == Category.BUS ? 1 : 7);
            if (kind == Category.RAIL) {
                Corridor pair = corridor(c, t, options);
                if (pair == null) continue;
                int length = pair.axis == 0 ? c.map.w : c.map.h;
                if (!fund(c, t, length, pair.a, pair.b)) continue;
                c.map.railAxis = pair.axis;
                c.map.railLine = pair.line;
                for (int p = 0; p < length; p++) {
                    int i = pair.axis == 0 ? c.map.idx(p, pair.line) : c.map.idx(pair.line, p);
                    if (c.map.terrain[i] == Tiles.FOREST) c.map.terrain[i] = Tiles.GRASS;
                    c.markTile(i);
                }
                c.event("rail", "начата прокладка железной дороги между двумя вокзалами", pair.a.x, pair.a.y, 1);
                return;
            }
            Site best = null;
            double high = Double.NEGATIVE_INFINITY;
            for (Site s : options) {
                int d = c.districts.of(s.street);
                double dist = Math.abs(s.x - c.centerX) + Math.abs(s.y - c.centerY);
                double score = -s.length * .8;
                if (kind == Category.AIRPORT) {
                    score += .22 * dist - Math.min(7, c.popD[d] * .06);
                    for (int y = s.y; y < s.y + t.h; y++)
                        for (int x = s.x; x < s.x + t.w; x++)
                            if (c.map.terrain[c.map.idx(x,y)] == Tiles.HILL) score -= 2;
                } else {
                    score += Math.min(3, c.popD[d] / 65.0) + c.congestion[s.street] - dist * .035;
                    for (Building b : c.byCat[kind.ordinal()])
                        if (Math.abs(b.x - s.x) + Math.abs(b.y - s.y) < 10) score -= 30;
                }
                if (score > high) { high = score; best = s; }
            }
            if (best != null && fund(c, t, 0, best)) return;
        }
    }

    private static List<Site> sites(City c, BuildingType t, int maxLength) {
        CityMap m = c.map;
        List<Site> result = new ArrayList<>();
        for (int n = 0; n < c.roads.n; n++) {
            int i = c.roads.tileOfNode[n];
            if (Tiles.highway(m.roadKind[i])) continue;
            for (int k = 0; k < 4; k++) {
                int dx = Tiles.DX[k], dy = Tiles.DY[k];
                for (int r = 1; r <= maxLength + 1; r++) {
                    int xx = m.x(i) + dx * r, yy = m.y(i) + dy * r;
                    if (!m.inside(xx, yy) || !m.buildable(m.idx(xx,yy))) break;
                    int x = xx - (dx == 0 ? t.w / 2 : dx < 0 ? t.w - 1 : 0);
                    int y = yy - (dy == 0 ? t.h / 2 : dy < 0 ? t.h - 1 : 0);
                    if (m.rectBuildable(x, y, t.w, t.h)) {
                        result.add(new Site(x, y, i, dx + dy * m.w, r - 1));
                        if (t.category != Category.RAIL) break;
                    }
                }
            }
        }
        return result;
    }

    // Железная дорога пересекает улицы, но не занимает их продольно.
    private static Corridor corridor(City c, BuildingType station, List<Site> sites) {
        CityMap m = c.map;
        Corridor best = null;
        for (int axis = 0; axis <= 1; axis++) {
            int len = axis == 0 ? m.w : m.h, span = axis == 0 ? m.h : m.w;
            for (int line = 1; line < span - 1; line++) {
                boolean valid = true, road = false;
                int water = 0;
                for (int p = 0; p < len; p++) {
                    int i = axis == 0 ? m.idx(p, line) : m.idx(line, p);
                    if (m.buildingAt[i] >= 0 || road && m.road[i] > 0) { valid = false; break; }
                    road = m.road[i] > 0;
                    if (m.terrain[i] == Tiles.WATER) water++;
                }
                if (!valid) continue;
                Site first = null, last = null;
                double lo = Double.POSITIVE_INFINITY, hi = Double.NEGATIVE_INFINITY;
                for (Site s : sites) {
                    int side = axis == 0 ? s.y : s.x;
                    if (side != line + 1 && side != line - (axis == 0 ? station.h : station.w)) continue;
                    int p = axis == 0 ? s.x : s.y;
                    if (p + .55 * s.length < lo) { lo = p + .55 * s.length; first = s; }
                    if (p - .55 * s.length > hi) { hi = p - .55 * s.length; last = s; }
                }
                if (hi - lo < 5 || clashes(m, first, last, station) || clashes(m, last, first, station)) continue;
                double score = hi - lo - water - Math.abs(line - (axis == 0 ? c.centerY : c.centerX)) * .4;
                if (best == null || score > best.score) best = new Corridor(axis, line, first, last, score);
            }
        }
        return best;
    }

    // Участки найдены на одной исходной карте. Проверяем оба подъезда до списания средств.
    private static boolean clashes(CityMap m, Site a, Site b, BuildingType station) {
        for (int j = 1; j <= a.length; j++) {
            int i = a.street + j * a.step;
            int x = m.x(i) - b.x, y = m.y(i) - b.y;
            if (x >= 0 && x < station.w && y >= 0 && y < station.h) return true;
            for (int k = 1; k <= b.length; k++) if (i == b.street + k * b.step) return true;
        }
        return false;
    }

    private static boolean fund(City c, BuildingType t, int rail, Site... sites) {
        int level = c.epoch.roadLevel();
        RoadSpec road = c.catalog.road(level);
        int links = 0;
        for (Site s : sites) links += s.length;
        double materials = sites.length * t.costMaterials + rail * 1.3 + links * road.costMaterials;
        double money = sites.length * t.costMoney + rail * 8 + links * road.costMoney;
        if (!Planner.affordable(c, materials, money, true) || c.money - money < 3 * c.expenses) return false;
        Planner.pay(c, materials, money);
        for (Site s : sites) {
            for (int j = 1; j <= s.length; j++) c.setRoad(s.street + s.step * j, level);
            c.addBuilding(t, s.x, s.y, false);
        }
        return true;
    }

    static List<Line> lines(City c) {
        List<Line> lines = new ArrayList<>();
        for (Building depot : c.byCat[Category.BUS.ordinal()]) {
            if (!depot.operating() || depot.entrance < 0) continue;
            Building home = null, end = null;
            double hi = -1;
            for (Building b : c.byCat[Category.HOUSING.ordinal()]) {
                if (!b.operating() || b.entrance < 0 || b.residents == 0) continue;
                double score = b.residents / (2.0 + Math.abs(b.x - depot.x) + Math.abs(b.y - depot.y));
                if (score > hi) { hi = score; home = b; }
            }
            if (home == null) continue;
            hi = -1;
            for (Building b : c.buildings) {
                if (!b.operating() || b.entrance < 0 || b == depot) continue;
                BuildingType t = c.type(b);
                int gap = Math.abs(b.x - home.x) + Math.abs(b.y - home.y);
                if (gap < 5 || t.jobs == 0 || t.category == Category.HOUSING) continue;
                double score = Math.min(30, t.jobs) + Math.min(15, gap)
                        + (t.category == Category.COMMERCE || t.category == Category.RAIL || t.category == Category.AIRPORT ? 12 : 0)
                        + Math.min(15, c.popD[home.district] * .01 + b.workers * .4);
                for (Line other : lines) if (other.destination == b) score -= 35;
                if (score > hi) { hi = score; end = b; }
            }
            if (end != null) lines.add(new Line(depot, home, end));
        }
        return lines;
    }

    // Пересадка на общественный транспорт разгружает именно обслуживаемые пары районов.
    static void distribute(City c) {
        for (Line line : lines(c)) {
            divert(c, line.home, line.destination, .28 * Services.staffing(line.depot, c.type(line.depot)));
        }
        Building first = null;
        for (Building b : c.byCat[Category.RAIL.ordinal()]) if (b.operating()) {
            if (first == null) first = b;
            else divert(c, first, b, .48 * Math.min(Services.staffing(first, c.type(first)), Services.staffing(b, c.type(b))));
        }
        for (Building b : c.byCat[Category.AIRPORT.ordinal()]) if (b.operating()) {
            double trips = Math.min(60, c.population() * .035) * Services.staffing(b, c.type(b));
            int center = c.districts.of(c.centerX, c.centerY);
            c.od[center * c.districts.count + b.district] += trips;
            c.od[b.district * c.districts.count + center] += trips;
        }
    }

    private static void divert(City c, Building a, Building b, double share) {
        int n = c.districts.count, w = c.districts.dw;
        for (int s = 0; s < n; s++) {
            if (Math.abs(s % w - a.district % w) + Math.abs(s / w - a.district / w) > 1) continue;
            for (int t = 0; t < n; t++) {
                if (s == t || Math.abs(t % w - b.district % w) + Math.abs(t / w - b.district / w) > 1) continue;
                if (s > t && Math.abs(t % w - a.district % w) + Math.abs(t / w - a.district / w) <= 1
                        && Math.abs(s % w - b.district % w) + Math.abs(s / w - b.district / w) <= 1) continue;
                boolean direct = (s == a.district && t == b.district) || (s == b.district && t == a.district);
                double k = direct ? share : share * .45;
                c.od[s * n + t] *= 1 - k;
                c.od[t * n + s] *= 1 - k;
            }
        }
    }
}
