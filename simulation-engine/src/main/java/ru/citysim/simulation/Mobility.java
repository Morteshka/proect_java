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

/**
 * Решения жителей: жильё, работа, учёба, магазины и досуг; поездки в матрицу «квартал → квартал»;
 * довольство. Выбор — из нескольких случайных кандидатов по формуле «время, комфорт, экономия»
 * с весами возрастной группы (молодые, взрослые, пожилые).
 */
final class Mobility {

    private static final int SAMPLES = 8;
    private static final double TRIP_JOB = 1.0;
    private static final double TRIP_SCHOOL = 0.7;
    private static final double TRIP_SHOP = 0.35;
    private static final double TRIP_LEISURE = 0.25;

    private Mobility() { }

    private static final class Ctx {
        City c;
        Agents a;
        Rng rng;
        EpochSpec es;
        int dCount;
        int centerDistrict;
        double maxWage = 1;
        double maxPrice = 1;
        /** Надбавка к привлекательности работы по категориям: город зовёт людей туда, где не хватает рук. */
        final double[] bonus = new double[Category.COUNT];
        final List<Building> jobsFree = new ArrayList<>();
        final List<Building> housesFree = new ArrayList<>();
        final List<Building> schoolsFree = new ArrayList<>();
    }

    static void run(City c) {
        Ctx x = new Ctx();
        x.c = c;
        x.a = c.agents;
        x.rng = c.rng;
        x.es = c.spec();
        x.dCount = c.districts.count;
        x.centerDistrict = c.districts.of(c.centerX, c.centerY);
        final boolean sanitation = !Double.isNaN(x.es.serviceMinutes(Category.SANITATION))
                && c.population() > 200;
        Arrays.fill(c.od, 0);
        Arrays.fill(c.popD, 0);
        Arrays.fill(c.unempD, 0);
        Arrays.fill(c.crimD, 0);
        Arrays.fill(c.happyD, 0);

        for (Building b : c.buildings) {
            if (!b.operating() || b.entrance < 0) {
                continue;
            }
            BuildingType t = c.type(b);
            if (t.jobs > 0 && b.workers < t.jobs) {
                x.jobsFree.add(b);
            }
            if (t.residents > 0 && b.residents < t.residents) {
                x.housesFree.add(b);
            }
            if (t.category == Category.EDUCATION && b.users < t.capacity) {
                x.schoolsFree.add(b);
            }
            x.maxWage = Math.max(x.maxWage, t.wage);
            x.maxPrice = Math.max(x.maxPrice, t.price);
        }

        // Запасы еды тают — фермы платят больше и люди охотнее идут работать в поле
        double cons = Math.max(1, c.population() * 0.9);
        if (c.foodBalance < 0 || c.food < cons * 4) {
            x.bonus[Category.FOOD.ordinal()] = c.foodOk ? 0.8 : 1.6;
        }
        // Пожарных, врачей и полицию держат укомплектованными — от них зависят жизни
        x.bonus[Category.HEALTH.ordinal()] = 0.25;
        x.bonus[Category.FIRE.ordinal()] = 0.2;
        x.bonus[Category.POLICE.ordinal()] = 0.2;

        Agents a = x.a;
        EpochSpec es = x.es;
        int workAge = es.workAge * 12;
        int retire = es.retireAge * 12;
        int schoolAge = es.schoolAge * 12;
        double taxPenalty = es.money ? 0.12 * Math.max(0, c.taxRate() - 0.1) / 0.24 : 0;
        double debtPenalty = es.money && c.money < 0 ? 0.05 : 0;
        int employed = 0;
        int unemployed = 0;
        int workforce = 0;
        int homeless = 0;
        int students = 0;
        int criminals = 0;
        int jailed = 0;
        double happySum = 0;
        int counted = 0;

        for (int i = 0; i < a.count; i++) {
            if (!a.alive(i)) {
                continue;
            }
            if (a.has(i, Agents.JAILED)) {
                if (c.tick >= a.until[i]) {
                    Building p = c.building(a.school[i]);
                    if (p != null) {
                        p.users--;
                    }
                    a.school[i] = -1;
                    a.set(i, Agents.JAILED, false);
                    a.set(i, Agents.CRIMINAL, x.rng.chance(0.4));
                } else {
                    jailed++;
                    continue;
                }
            }
            int age = a.ageMonths[i];
            int group = age < 30 * 12 ? 0 : age < retire ? 1 : 2;
            int phase = (i + c.tick) % 12;

            Building home = c.building(a.home[i]);
            if (home == null) {
                a.home[i] = -1;
                if (age >= workAge || c.rng.chance(0.5)) {
                    home = findHome(x, i, group, null);
                }
            } else if (!x.housesFree.isEmpty() && age >= workAge
                    && ((phase == 0 && a.happiness[i] < 0.45)
                        || (home.residents > c.type(home).residents && x.rng.chance(0.25)))) {
                Building better = findHome(x, i, group, home);
                if (better != null) {
                    home = better;
                }
            }
            if (home == null) {
                homeless++;
            }
            int hd = home != null ? home.district : x.centerDistrict;

            // Роль: ребёнок, работник, пенсионер.
            boolean hasRole;
            Building job = c.building(a.job[i]);
            if (age < workAge) {
                releaseJob(c, a, i, job);
                job = null;
                if (age >= schoolAge) {
                    Building s = c.building(a.school[i]);
                    if (s == null || !s.operating()) {
                        if (s != null) {
                            s.users--;
                        }
                        a.school[i] = -1;
                        s = findSchool(x, i, hd);
                    }
                    if (s != null) {
                        students++;
                        int edu = a.education[i] & 0xFF;
                        if (edu < 250) {
                            a.education[i] = (byte) (edu + 1);
                        }
                    }
                    hasRole = true;
                } else {
                    hasRole = true;
                }
            } else if (age < retire) {
                Building s = c.building(a.school[i]);
                if (s != null) {
                    s.users--;
                    a.school[i] = -1;
                }
                workforce++;
                if (a.has(i, Agents.CRIMINAL)) {
                    releaseJob(c, a, i, job);
                    job = null;
                    criminals++;
                } else {
                    if (job != null && (!job.operating() || job.workers > c.type(job).jobs + 1)) {
                        releaseJob(c, a, i, job);
                        job = null;
                    }
                    if (job == null) {
                        if (x.rng.chance(0.8)) {
                            job = findJob(x, i, group, hd, null);
                        }
                    } else if (phase == 6 && !x.jobsFree.isEmpty()) {
                        Building better = findJob(x, i, group, hd, job);
                        if (better != null) {
                            job = better;
                        }
                    }
                }
                if (job != null) {
                    employed++;
                } else {
                    unemployed++;
                    c.unempD[hd]++;
                }
                // В первобытной эпохе безработные кормятся собирательством — им есть чем заняться.
                hasRole = job != null || (!es.money && !a.has(i, Agents.CRIMINAL));
            } else {
                releaseJob(c, a, i, job);
                job = null;
                hasRole = true;
            }
            if (a.has(i, Agents.CRIMINAL)) {
                c.crimD[hd]++;
            }

            // Магазины и досуг (выбор пересматривается раз в полгода).
            Building shop = c.building(a.shop[i]);
            if (shop == null || phase == 3) {
                shop = chooseService(x, i, group, hd, Category.COMMERCE);
                a.shop[i] = shop == null ? -1 : shop.id;
            }
            Building fun = c.building(a.leisure[i]);
            if (fun == null || phase == 9) {
                fun = chooseService(x, i, group, hd, Category.LEISURE);
                a.leisure[i] = fun == null ? -1 : fun.id;
            }

            // Поездки.
            int base = hd * x.dCount;
            float commute = 0;
            if (home != null) {
                if (job != null && job.district >= 0) {
                    c.od[base + job.district] += TRIP_JOB;
                    commute = c.travel(hd, job.district);
                }
                Building sch = c.building(a.school[i]);
                if (sch != null && sch.district >= 0) {
                    c.od[base + sch.district] += TRIP_SCHOOL;
                    commute = Math.max(commute, c.travel(hd, sch.district));
                }
                if (shop != null && shop.district >= 0) {
                    c.od[base + shop.district] += TRIP_SHOP;
                }
                if (fun != null && fun.district >= 0) {
                    c.od[base + fun.district] += TRIP_LEISURE;
                }
            }

            // Довольство.
            double h = 0;
            if (home != null) {
                BuildingType ht = c.type(home);
                h += 0.14 + 0.06 * ht.comfort;
                if (home.residents > ht.residents) {
                    h -= 0.06;
                }
            }
            if (c.foodOk) {
                h += 0.14;
            }
            if (hasRole) {
                h += 0.12;
            }
            h += 0.09 * c.coverage(Category.COMMERCE, hd);
            h += 0.09 * c.coverage(Category.LEISURE, hd);
            h += 0.10 * c.coverage(Category.HEALTH, hd);
            h += 0.10 * (1 - c.crime[hd]);
            if (job != null && commute < City.INF) {
                h += 0.08 * (1 - Math.min(1, commute / 45.0));
            } else {
                h += 0.05;
            }
            h += 0.06 * (1 - c.pollution[hd]);
            h -= .052 * c.noise[hd];
            if (sanitation) {
                h -= 0.05 * (1 - c.coverage(Category.SANITATION, hd));
            }
            if (a.has(i, Agents.SICK)) {
                h -= 0.08;
            }
            h -= taxPenalty + debtPenalty;
            h += c.mood;
            h = Math.max(0, Math.min(1, h));
            float smoothed = (float) (a.happiness[i] * 0.7 + h * 0.3);
            a.happiness[i] = smoothed;
            happySum += smoothed;
            counted++;
            c.popD[hd]++;
            c.happyD[hd] += smoothed;
        }
        c.employed = employed;
        c.unemployed = unemployed;
        c.workforce = workforce;
        c.homeless = homeless;
        c.students = students;
        c.criminals = criminals;
        c.jailed = jailed;
        c.avgHappiness = counted == 0 ? 0 : happySum / counted;
    }

    private static void releaseJob(City c, Agents a, int i, Building job) {
        if (job != null) {
            job.workers--;
            c.markBuilding(job);
        }
        a.job[i] = -1;
    }

    private static double score(City c, int group, float minutes, double comfort, double economy) {
        double[] w = c.strategy.agentWeights[group];
        return -w[0] * minutes / 30.0 + w[1] * comfort + w[2] * economy;
    }

    private static Building findJob(Ctx x, int i, int group, int hd, Building current) {
        List<Building> list = x.jobsFree;
        if (list.isEmpty()) {
            return null;
        }
        City c = x.c;
        int bestIdx = -1;
        double best = current == null ? -1e9 : jobScore(x, group, hd, current) + 0.15;
        for (int k = 0; k < SAMPLES; k++) {
            int idx = x.rng.nextInt(list.size());
            Building b = list.get(idx);
            if (b == current) {
                continue;
            }
            double s = jobScore(x, group, hd, b);
            if (s > best) {
                best = s;
                bestIdx = idx;
            }
        }
        if (bestIdx < 0) {
            return null;
        }
        Building b = list.get(bestIdx);
        if (current != null) {
            current.workers--;
            c.markBuilding(current);
        }
        b.workers++;
        c.markBuilding(b);
        x.a.job[i] = b.id;
        if (b.workers >= c.type(b).jobs) {
            swapRemove(list, bestIdx);
        }
        return b;
    }

    private static double jobScore(Ctx x, int group, int hd, Building b) {
        float t = x.c.travel(hd, b.district);
        if (t >= City.INF) {
            return -1e9;
        }
        BuildingType bt = x.c.type(b);
        return score(x.c, group, t, bt.comfort, bt.wage / x.maxWage) + x.bonus[bt.category.ordinal()];
    }

    private static Building findHome(Ctx x, int i, int group, Building current) {
        List<Building> list = x.housesFree;
        if (list.isEmpty()) {
            return null;
        }
        City c = x.c;
        Building job = c.building(x.a.job[i]);
        int anchor = job != null ? job.district : x.centerDistrict;
        int bestIdx = -1;
        double best = current == null ? -1e9 : homeScore(x, group, anchor, current) + 0.2;
        for (int k = 0; k < SAMPLES; k++) {
            int idx = x.rng.nextInt(list.size());
            Building b = list.get(idx);
            if (b == current) {
                continue;
            }
            double s = homeScore(x, group, anchor, b);
            if (s > best) {
                best = s;
                bestIdx = idx;
            }
        }
        if (bestIdx < 0) {
            return null;
        }
        Building b = list.get(bestIdx);
        if (current != null) {
            current.residents--;
            c.markBuilding(current);
        }
        b.residents++;
        c.markBuilding(b);
        x.a.home[i] = b.id;
        if (b.residents >= c.type(b).residents) {
            swapRemove(list, bestIdx);
        }
        return b;
    }

    private static double homeScore(Ctx x, int group, int anchor, Building b) {
        City c = x.c;
        float t = c.travel(b.district, anchor);
        if (t >= City.INF) {
            t = 60;
        }
        BuildingType bt = c.type(b);
        int d = b.district;
        double comfort = bt.comfort + 0.3 * c.coverage(Category.LEISURE, d) + 0.2 * (1 - c.pollution[d]);
            comfort += .12 * c.coverage(Category.COMMERCE, d) - .22 * c.noise[d];
        double economy = 1 - bt.price / x.maxPrice;
        return score(c, group, t, comfort, economy) + 0.25 * (1 - c.crime[d]) + 0.15 * c.coverage(Category.HEALTH, d);
    }

    private static Building findSchool(Ctx x, int i, int hd) {
        List<Building> list = x.schoolsFree;
        if (list.isEmpty()) {
            return null;
        }
        City c = x.c;
        double limit = x.es.serviceMinutes(Category.EDUCATION) * 2;
        int bestIdx = -1;
        float best = Float.MAX_VALUE;
        for (int k = 0; k < SAMPLES; k++) {
            int idx = x.rng.nextInt(list.size());
            float t = c.travel(hd, list.get(idx).district);
            if (t < best && t <= limit) {
                best = t;
                bestIdx = idx;
            }
        }
        if (bestIdx < 0) {
            return null;
        }
        Building b = list.get(bestIdx);
        b.users++;
        x.a.school[i] = b.id;
        if (b.users >= c.type(b).capacity) {
            swapRemove(list, bestIdx);
        }
        return b;
    }

    private static Building chooseService(Ctx x, int i, int group, int hd, Category cat) {
        List<Building> list = x.c.byCat[cat.ordinal()];
        if (list.isEmpty()) {
            return null;
        }
        City c = x.c;
        Building best = null;
        double bestScore = -1e9;
        int samples = Math.min(SAMPLES, list.size());
        for (int k = 0; k < samples; k++) {
            Building b = list.get(x.rng.nextInt(list.size()));
            if (!b.operating()) {
                continue;
            }
            float t = c.travel(hd, b.district);
            if (t >= City.INF) {
                continue;
            }
            BuildingType bt = c.type(b);
            double s = score(c, group, t, bt.comfort, 1 - bt.price / x.maxPrice);
            if (s > bestScore) {
                bestScore = s;
                best = b;
            }
        }
        return best;
    }

    private static void swapRemove(List<Building> list, int idx) {
        int last = list.size() - 1;
        list.set(idx, list.get(last));
        list.remove(last);
    }
}
