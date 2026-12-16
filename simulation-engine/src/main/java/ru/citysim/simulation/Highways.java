package ru.citysim.simulation;

import java.util.ArrayList;
import java.util.List;
import ru.citysim.model.Epoch;
import ru.citysim.model.catalog.RoadSpec;
import ru.citysim.model.world.CityMap;
import ru.citysim.model.world.Tiles;

/**
 * Магистраль и кольцевые развязки.
 *
 * <p>Магистраль — прямая трасса от края до края карты: по ней идёт транзит в соседние города,
 * а горожане пользуются ею как быстрым объездом через город. С улицами она связана только
 * развязками; в остальных местах улицы упираются в неё. Город прокладывает её, когда вырос
 * в индустриальную эпоху, — в стороне от застройки, по линии своей дорожной сетки.
 *
 * <p>Кольцо ставится на загруженный перекрёсток: без светофорной остановки он пропускает больше машин.
 */
final class Highways {

    /** Пропускная способность и скорость магистрали относительно улицы того же уровня. */
    static final double CAPACITY = 3.0;
    static final double SPEED = 2.2;
    static final double EXIT_CAPACITY = 1.8;
    static final double ROUNDABOUT_CAPACITY = 1.45;
    /** Обычный перекрёсток со светофором/помехой справа пропускает меньше прямого участка. */
    static final double CROSSING_CAPACITY = 0.8;

    private Highways() { }

    static void run(City c) {
        if (c.epoch.ordinal() < Epoch.INDUSTRIAL.ordinal() || c.population() == 0) {
            return;
        }
        if (c.hwAxis < 0) {
            int pop = c.population();
            boolean wanted = pop >= 650 || (pop >= 350 && c.avgCongestion > 0.55)
                    || c.epoch.ordinal() >= Epoch.POST_INDUSTRIAL.ordinal();
            if (wanted && c.tick % 6 == 0) {
                build(c);
            }
            return;
        }
        if (c.tick % 12 == 5) {
            addExits(c);
        }
        if (c.tick % 12 == 7 && c.population() * (.7 + c.strategy.roadInvestment) >= 500) {
            interchange(c);
        }
        if (c.tick % 6 == 2) {
            roundabouts(c);
        }
    }

    // ------------------------------------------------------------------ Трасса

    /** Ищет линию сетки за пределами застройки, где трасса пройдёт от края до края. */
    static void build(City c) {
        CityMap map = c.map;
        int sp = c.strategy.roadSpacing;
        int minX = map.w;
        int minY = map.h;
        int maxX = -1;
        int maxY = -1;
        for (int i = 0; i < map.size(); i++) {
            if (map.road[i] > 0 || map.buildingAt[i] >= 0) {
                int x = map.x(i);
                int y = map.y(i);
                minX = Math.min(minX, x);
                maxX = Math.max(maxX, x);
                minY = Math.min(minY, y);
                maxY = Math.max(maxY, y);
            }
        }
        if (maxX < 0) {
            return;
        }
        int bestAxis = -1;
        int bestLine = -1;
        double bestScore = -1e18;
        for (int axis = 0; axis < 2; axis++) {
            int len = axis == 0 ? map.w : map.h;
            int across = axis == 0 ? map.h : map.w;
            int grid = axis == 0 ? c.gridY : c.gridX;
            int lo = axis == 0 ? minY : minX;
            int hi = axis == 0 ? maxY : maxX;
            for (int line = 3; line < across - 3; line++) {
                if (Math.floorMod(line - grid, sp) != 0) {
                    continue;
                }
                int water = 0;
                int crossings = 0;
                int run = 0;
                boolean ok = true;
                for (int p = 0; p < len && ok; p++) {
                    int i = axis == 0 ? map.idx(p, line) : map.idx(line, p);
                    if (map.buildingAt[i] >= 0 || map.railAt(i) && axis == map.railAxis) {
                        ok = false;
                    } else if (map.road[i] > 0) {
                        crossings++;
                        run++;
                        // вдоль линии уже идёт улица — трассу сюда не положить
                        ok = run < 2;
                    } else {
                        run = 0;
                        if (map.terrain[i] == Tiles.WATER) {
                            water++;
                        }
                    }
                }
                if (!ok) {
                    continue;
                }
                int gap = line < lo ? lo - line : line > hi ? line - hi : 0;
                double score = -Math.abs(gap - 4) * 0.6 - water * 0.5 - crossings * 0.4
                        + (gap == 0 ? -3 : 0) + c.rng.nextDouble() * 0.3;
                if (score > bestScore) {
                    bestScore = score;
                    bestAxis = axis;
                    bestLine = line;
                }
            }
        }
        if (bestAxis < 0) {
            return;
        }
        int len = bestAxis == 0 ? map.w : map.h;
        int level = Math.max(3, c.epoch.roadLevel());
        RoadSpec spec = c.catalog.road(level);
        double money = 0;
        double mats = 0;
        for (int p = 0; p < len; p++) {
            int i = bestAxis == 0 ? map.idx(p, bestLine) : map.idx(bestLine, p);
            if (map.road[i] == 0) {
                double mult = map.terrain[i] == Tiles.WATER ? 5 : 2;
                money += spec.costMoney * mult;
                mats += spec.costMaterials * mult;
            }
        }
        if (!Planner.affordable(c, mats, money, false) || (c.spec().money && c.money - money < 6 * c.expenses)) {
            return;
        }
        Planner.pay(c, mats, money);
        byte hw = bestAxis == 0 ? Tiles.RK_HIGHWAY_X : Tiles.RK_HIGHWAY_Y;
        byte ex = bestAxis == 0 ? Tiles.RK_EXIT_X : Tiles.RK_EXIT_Y;
        c.hwAxis = bestAxis;
        c.hwLine = bestLine;
        for (int p = 0; p < len; p++) {
            int i = bestAxis == 0 ? map.idx(p, bestLine) : map.idx(bestLine, p);
            boolean crossing = map.road[i] > 0;
            map.roadKind[i] = crossing ? ex : hw;
            c.setRoad(i, Math.max(level, map.road[i]));
            c.networkDirty = true;
        }
        // Развязки к городу: через одну линию сетки в пределах застройки, плюс подъезды к ним
        int grid = bestAxis == 0 ? c.gridX : c.gridY;
        int lo = bestAxis == 0 ? minX : minY;
        int hi = bestAxis == 0 ? maxX : maxY;
        int step = sp * 2;
        int made = 0;
        for (int p = 1; p < len - 1; p++) {
            if (Math.floorMod(p - grid, step) != 0 || p < lo - sp || p > hi + sp) {
                continue;
            }
            int i = bestAxis == 0 ? map.idx(p, bestLine) : map.idx(bestLine, p);
            if (map.roadKind[i] == ex) {
                made++;
                continue;
            }
            if (link(c, bestAxis, bestLine, p, level)) {
                map.roadKind[i] = ex;
                c.markTile(i);
                made++;
            }
        }
        if (made == 0) {
            // Хоть одна развязка нужна: ближайшая к центру линия сетки
            int p = bestAxis == 0 ? c.centerX : c.centerY;
            p -= Math.floorMod(p - grid, sp);
            int i = bestAxis == 0 ? map.idx(p, bestLine) : map.idx(bestLine, p);
            link(c, bestAxis, bestLine, p, level);
            map.roadKind[i] = ex;
            c.markTile(i);
        }
        c.networkDirty = true;
        int x = bestAxis == 0 ? map.w / 2 : bestLine;
        int y = bestAxis == 0 ? bestLine : map.h / 2;
        c.event("highway", "построена магистраль: транзит в соседние города идёт в обход улиц, съезды ведут в город",
                x, y, 1);
    }

    /**
     * Подъезд от развязки к городу: по поперечной линии сетки до ближайшей улицы (с обеих сторон,
     * если там уже есть дороги). Возвращает, получилась ли связь.
     */
    private static boolean link(City c, int axis, int line, int p, int level) {
        CityMap map = c.map;
        RoadSpec spec = c.catalog.road(level);
        boolean any = false;
        int limit = c.strategy.roadSpacing * 3;
        for (int side = -1; side <= 1; side += 2) {
            List<Integer> path = new ArrayList<>();
            boolean reached = false;
            for (int k = 1; k <= limit; k++) {
                int q = line + side * k;
                int x = axis == 0 ? p : q;
                int y = axis == 0 ? q : p;
                if (!map.inside(x, y)) {
                    break;
                }
                int i = map.idx(x, y);
                if (map.road[i] > 0) {
                    reached = !Tiles.highway(map.roadKind[i]);
                    break;
                }
                if (!map.roadable(i, true) || map.railAt(i) && axis != map.railAxis) {
                    break;
                }
                path.add(i);
            }
            if (!reached) {
                continue;
            }
            double money = 0;
            double mats = 0;
            for (int i : path) {
                double mult = map.terrain[i] == Tiles.WATER ? 4 : 1;
                money += spec.costMoney * mult;
                mats += spec.costMaterials * mult;
            }
            if (!Planner.affordable(c, mats, money, false)) {
                continue;
            }
            Planner.pay(c, mats, money);
            for (int i : path) {
                c.setRoad(i, level);
            }
            any = true;
        }
        return any;
    }

    /** Улица подошла к трассе, а развязки поблизости нет — строим съезд. */
    private static void addExits(City c) {
        CityMap map = c.map;
        int axis = c.hwAxis;
        int line = c.hwLine;
        int len = axis == 0 ? map.w : map.h;
        int minGap = Math.max(6, c.strategy.roadSpacing * 2 - 1);
        byte ex = axis == 0 ? Tiles.RK_EXIT_X : Tiles.RK_EXIT_Y;
        int lastExit = -1000;
        int[] exits = new int[len];
        int ne = 0;
        for (int p = 0; p < len; p++) {
            if (map.roadKind[tile(map, axis, line, p)] == ex) {
                exits[ne++] = p;
            }
        }
        for (int p = 1; p < len - 1; p++) {
            int i = tile(map, axis, line, p);
            if (map.roadKind[i] == ex) {
                lastExit = p;
                continue;
            }
            if (!streetBeside(c, axis, line, p)) {
                continue;
            }
            int nearest = Integer.MAX_VALUE;
            for (int k = 0; k < ne; k++) {
                nearest = Math.min(nearest, Math.abs(exits[k] - p));
            }
            if (nearest < minGap || p - lastExit < minGap) {
                continue;
            }
            double money = c.catalog.road(map.road[i]).costMoney * 6.0;
            if (!Planner.affordable(c, 0, money, false)) {
                return;
            }
            Planner.pay(c, 0, money);
            map.roadKind[i] = ex;
            c.markTile(i);
            c.networkDirty = true;
            exits[ne++] = p;
            lastExit = p;
            c.event("highway", "открыт новый съезд с магистрали", map.x(i), map.y(i), 0);
            return;
        }
    }

    // Петля между двумя съездами даёт второй путь на магистраль. Сначала
    // ищем место целиком, не оставляя обрывков съезда при нехватке средств.
    static void interchange(City c) {
        CityMap m = c.map;
        int axis = c.hwAxis, line = c.hwLine, count = 0;
        if (axis < 0) return;
        for (byte kind : m.roadKind) if (kind == Tiles.RK_RAMP) count++;
        if (count >= 14) return;
        int len = axis == 0 ? m.w : m.h, span = axis == 0 ? m.h : m.w;
        int level = c.epoch.roadLevel();
        byte exit = axis == 0 ? Tiles.RK_EXIT_X : Tiles.RK_EXIT_Y;
        RoadSpec road = c.catalog.road(level);
        List<Integer> best = null;
        int end = -1;
        double high = -1;
        for (int p = 1; p < len - 1; p++) {
            int start = tile(m, axis, line, p);
            if (m.roadKind[start] != exit) continue;
            for (int side : new int[]{-1, 1}) for (int run : new int[]{-4, 4}) {
                if (line + side * 2 < 0 || line + side * 2 >= span || p + run < 1 || p + run >= len - 1) continue;
                int far = tile(m, axis, line, p + run);
                if (m.roadKind[far] == exit) continue;
                List<Integer> path = new ArrayList<>();
                for (int j = 0; j <= 6; j++) {
                    int offset = Math.min(4, Math.max(0, j - 1)) * Integer.signum(run);
                    int i = tile(m, axis, line + side * (j == 0 || j == 6 ? 1 : 2), p + offset);
                    if (j == 0 && m.road[i] > 0 && m.roadKind[i] == Tiles.RK_STREET) continue;
                    if (!m.buildable(i)) { path.clear(); break; }
                    path.add(i);
                }
                if (path.isEmpty()) continue;
                double score = c.congestion[start] + (path.size() == 6 ? .5 : 0);
                if (score > high) { high = score; best = path; end = far; }
            }
        }
        if (best == null) return;
        double mats = best.size() * road.costMaterials, money = (best.size() + 4) * road.costMoney;
        if (!Planner.affordable(c, mats, money, true)) return;
        Planner.pay(c, mats, money);
        for (int i : best) {
            m.roadKind[i] = Tiles.RK_RAMP;
            c.setRoad(i, level);
        }
        m.roadKind[end] = exit;
        c.markTile(end);
        c.event("highway", "открыта петлевая развязка с дополнительным съездом", m.x(end), m.y(end), 1);
    }

    private static int tile(CityMap map, int axis, int line, int p) {
        return axis == 0 ? map.idx(p, line) : map.idx(line, p);
    }

    private static boolean streetBeside(City c, int axis, int line, int p) {
        CityMap map = c.map;
        for (int side = -1; side <= 1; side += 2) {
            int x = axis == 0 ? p : line + side;
            int y = axis == 0 ? line + side : p;
            if (map.inside(x, y)) {
                int i = map.idx(x, y);
                if (map.road[i] > 0 && map.roadKind[i] == Tiles.RK_STREET) {
                    return true;
                }
            }
        }
        return false;
    }

    // ------------------------------------------------------------------ Кольца

    /** Загруженные перекрёстки на четыре стороны перестраиваются в кольцо (не больше двух за раз). */
    static void roundabouts(City c) {
        CityMap map = c.map;
        int rings = 0;
        for (int i = 0; i < map.size(); i++) {
            if (map.roadKind[i] == Tiles.RK_ROUNDABOUT) {
                rings++;
            }
        }
        int made = 0;
        int limit = Math.min(2, 3 + c.population() / 1000 - rings);
        for (int i = 0; i < map.size() && made < limit; i++) {
            if (map.road[i] < 3 || map.roadKind[i] != Tiles.RK_STREET || c.congestion[i] < 0.85) {
                continue;
            }
            int x = map.x(i);
            int y = map.y(i);
            if (streets(map, x, y) < 4 || ringNear(map, x, y)) {
                continue;
            }
            double money = c.catalog.road(map.road[i]).costMoney * 10.0;
            if (!Planner.affordable(c, 0, money, false) || (c.spec().money && c.money - money < 6 * c.expenses)) {
                return;
            }
            Planner.pay(c, 0, money);
            map.roadKind[i] = Tiles.RK_ROUNDABOUT;
            c.markTile(i);
            made++;
            c.event("roundabout", "загруженный перекрёсток перестроен в кольцевую развязку", x, y, 0);
        }
    }

    /** Сколько соседних клеток — обычные улицы (не магистраль). */
    static int streets(CityMap map, int x, int y) {
        int n = 0;
        for (int d = 0; d < 4; d++) {
            int xx = x + Tiles.DX[d];
            int yy = y + Tiles.DY[d];
            if (map.inside(xx, yy)) {
                int j = map.idx(xx, yy);
                if (map.road[j] > 0 && !Tiles.highway(map.roadKind[j])) {
                    n++;
                }
            }
        }
        return n;
    }

    private static boolean ringNear(CityMap map, int x, int y) {
        for (int yy = y - 2; yy <= y + 2; yy++) {
            for (int xx = x - 2; xx <= x + 2; xx++) {
                if (map.inside(xx, yy) && map.roadKind[map.idx(xx, yy)] != Tiles.RK_STREET) {
                    return true;
                }
            }
        }
        return false;
    }

    /** Число дорожных соседей клетки, с которыми она связана (для «перекрёсток или нет»). */
    static int links(City c, int node) {
        int n = 0;
        int base = node * 4;
        for (int k = 0; k < 4; k++) {
            if (c.roads.nb[base + k] >= 0) {
                n++;
            }
        }
        return n;
    }

    /** Транзит в соседние города: машин на клетке трассы за месяц (условные единицы загрузки). */
    static double transit(City c, int level) {
        double base = c.catalog.road(level).capacity * CAPACITY;
        double share = 0.18 + 0.07 * (c.epoch.ordinal() - Epoch.INDUSTRIAL.ordinal());
        return base * share * (0.8 + 0.4 * Math.min(1, c.population() / 6000.0));
    }
}
