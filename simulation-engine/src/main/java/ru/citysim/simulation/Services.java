package ru.citysim.simulation;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import ru.citysim.model.Category;
import ru.citysim.model.Rng;
import ru.citysim.model.catalog.BuildingType;
import ru.citysim.model.catalog.EpochSpec;
import ru.citysim.model.world.Agents;
import ru.citysim.model.world.Building;
import ru.citysim.model.world.Districts;
import ru.citysim.model.world.Tiles;

/**
 * Доступность служб (время доезда по дорогам с пробками), загрязнение, преступность и аресты.
 */
final class Services {

    private Services() { }

    static void run(City c) {
        Districts ds = c.districts;
        int dc = ds.count;
        int pop = c.population();
        for (Category cat : Category.values()) {
            if (!cat.isService()) {
                continue;
            }
            int base = cat.ordinal() * dc;
            Arrays.fill(c.svcMin, base, base + dc, City.INF);
            double totalCap = 0;
            for (Building b : c.byCat[cat.ordinal()]) {
                if (!b.operating() || b.district < 0 || b.entrance < 0) {
                    continue;
                }
                BuildingType t = c.type(b);
                double staff = staffing(b, t);
                if (staff <= 0) {
                    continue;
                }
                totalCap += t.capacity * staff;
                int row = b.district * dc;
                for (int d = 0; d < dc; d++) {
                    float v = c.travel[row + d];
                    if (v < c.svcMin[base + d]) {
                        c.svcMin[base + d] = v;
                    }
                }
            }
            c.capFactor[cat.ordinal()] = pop == 0 ? 0 : Math.min(1, totalCap / pop);
        }
        computePollution(c);
        computeCrime(c);
        crimeDynamics(c);
    }

    static double staffing(Building b, BuildingType t) {
        if (t.jobs == 0) {
            return 1;
        }
        return Math.min(1, b.workers / (double) t.jobs);
    }

    private static void computePollution(City c) {
        Districts ds = c.districts;
        float[] p = c.pollution;
        Arrays.fill(p, 0);
        Arrays.fill(c.noise, 0);
        // Относительная нагрузка квартала. Пробки увеличивают шум и выхлопы.
        for (int i = 0; i < c.map.size(); i++) {
            int level = c.map.road[i];
            if (level < 3 && !c.map.railAt(i)) continue;
            int d = ds.of(i);
            if (c.map.railAt(i)) c.noise[d] += .017f;
            if (level < 3) continue;
            double traffic = Math.min(1.6, c.congestion[i]);
            c.noise[d] += traffic * .065 + (Tiles.highway(c.map.roadKind[i]) ? .017 : .001);
            p[d] += traffic * .014;
        }
        for (Building b : c.buildings) {
            if (!b.operating()) {
                continue;
            }
            BuildingType t = c.type(b);
            double noise = switch (t.category) {
                case INDUSTRY -> .26 * (.3 + .7 * staffing(b,t));
                case AIRPORT -> .75;
                case BUS, RAIL -> .19;
                case LEISURE -> t.pollution < 0 ? -.14 : 0;
                default -> 0;
            };
            if (t.pollution == 0 && noise == 0) {
                continue;
            }
            double amount = t.pollution * (t.pollution > 0 ? 0.3 + 0.7 * staffing(b, t) : 1) * (t.w * t.h) / 4.0;
            int d = ds.of(b.x, b.y);
            int dx = d % ds.dw;
            int dy = d / ds.dw;
            for (int yy = dy - 1; yy <= dy + 1; yy++) {
                for (int xx = dx - 1; xx <= dx + 1; xx++) {
                    if (xx < 0 || yy < 0 || xx >= ds.dw || yy >= ds.dh) {
                        continue;
                    }
                    p[yy * ds.dw + xx] += (float) (amount * (xx == dx && yy == dy ? 1.0 : 0.4));
                    c.noise[yy * ds.dw + xx] += (float) (noise * (xx == dx && yy == dy ? 1 : .22));
                }
            }
        }
        double weighted = 0;
        int total = 0;
        for (int d = 0; d < p.length; d++) {
            p[d] = (float) Math.max(0, Math.min(1, p[d] * 0.6));
            c.noise[d] = Math.max(0, Math.min(1, c.noise[d]));
            weighted += p[d] * c.popD[d];
            total += c.popD[d];
        }
        c.avgPollution = total == 0 ? 0 : weighted / total;
    }

    private static void computeCrime(City c) {
        double weighted = 0;
        int total = 0;
        for (int d = 0; d < c.crime.length; d++) {
            int pd = c.popD[d];
            if (pd == 0) {
                c.crime[d] = 0;
                continue;
            }
            double raw = Math.min(1, c.crimD[d] * 5.0 / Math.max(10, pd));
            c.crime[d] = (float) (raw * (1 - 0.6 * c.coverage(Category.POLICE, d)));
            weighted += c.crime[d] * pd;
            total += pd;
        }
        c.avgCrime = total == 0 ? 0 : weighted / total;
    }

    private static void crimeDynamics(City c) {
        Agents a = c.agents;
        Rng rng = c.rng;
        EpochSpec es = c.spec();
        int workAge = es.workAge * 12;
        int retire = es.retireAge * 12;
        int center = c.districts.of(c.centerX, c.centerY);
        List<Building> prisons = new ArrayList<>();
        for (Building b : c.byCat[Category.PRISON.ordinal()]) {
            if (b.operating() && b.users < c.type(b).capacity) {
                prisons.add(b);
            }
        }
        boolean highCrime = c.avgCrime > 0.12;
        for (int i = 0; i < a.count; i++) {
            if (!a.alive(i) || a.has(i, Agents.JAILED)) {
                continue;
            }
            int age = a.ageMonths[i];
            if (age < workAge || age >= retire) {
                continue;
            }
            Building home = c.building(a.home[i]);
            int d = home != null ? home.district : center;
            double police = c.coverage(Category.POLICE, d);
            if (a.has(i, Agents.CRIMINAL)) {
                if (rng.chance(0.004 * (1 - 0.8 * police))) {
                    for (int tries = 0; tries < 6; tries++) {
                        int v = rng.nextInt(a.count);
                        if (v != i && a.alive(v) && !a.has(v, Agents.JAILED)) {
                            c.removeAgent(v, City.CAUSE_CRIME);
                            break;
                        }
                    }
                }
                double army = highCrime ? c.coverage(Category.MILITARY, d) : 0;
                if (rng.chance(0.25 * police + 0.15 * army)) {
                    Building prison = prisons.isEmpty() ? null : prisons.get(rng.nextInt(prisons.size()));
                    if (prison != null) {
                        jail(c, i, prison);
                        if (prison.users >= c.type(prison).capacity) {
                            prisons.remove(prison);
                        }
                    } else if (rng.chance(0.3)) {
                        a.set(i, Agents.CRIMINAL, false);
                    }
                } else if (a.happiness[i] > 0.55 && rng.chance(0.03)) {
                    a.set(i, Agents.CRIMINAL, false);
                }
            } else if (a.happiness[i] < 0.6) {
                // Безработные и несчастные чаще становятся преступниками; плотность усиливает риск.
                double density = Math.min(2, c.popD[d] / 120.0);
                double base = a.job[i] < 0 ? 0.006 : 0.0006;
                double p = base * (1 - 0.7 * police) * (1.4 - a.happiness[i]) * (0.6 + 0.4 * density);
                if (rng.chance(p)) {
                    a.set(i, Agents.CRIMINAL, true);
                }
            }
        }
    }

    private static void jail(City c, int i, Building prison) {
        Agents a = c.agents;
        Building job = c.building(a.job[i]);
        if (job != null) {
            job.workers--;
        }
        a.job[i] = -1;
        Building school = c.building(a.school[i]);
        if (school != null) {
            school.users--;
        }
        a.set(i, Agents.JAILED, true);
        a.school[i] = prison.id;
        a.until[i] = c.tick + 18 + c.rng.nextInt(19);
        prison.users++;
        c.markBuilding(prison);
    }
}
