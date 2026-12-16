package ru.citysim.simulation;

import java.util.ArrayList;
import java.util.List;
import ru.citysim.model.Category;
import ru.citysim.model.Epoch;
import ru.citysim.model.Rng;
import ru.citysim.model.catalog.BuildingType;
import ru.citysim.model.catalog.EpochSpec;
import ru.citysim.model.catalog.RoadSpec;
import ru.citysim.model.world.Building;
import ru.citysim.model.world.CityMap;
import ru.citysim.model.world.RoadNetwork;
import ru.citysim.model.world.Tiles;

/**
 * Градостроитель: по геному решает, что строить, где и когда. Считает потребности города,
 * умножает их на приоритеты генома, выбирает участок по правилам размещения, тянет дороги
 * по сетке с шагом из генома, завершает стройки и постепенные апгрейды.
 */
final class Planner {

    private static final int SITE_TRIES = 48;
    private static final int ROAD_TRIES = 40;

    private Planner() { }

    static void run(City c) {
        completeWork(c);
        startUpgrades(c);
        upgradeRoads(c);
        if (c.failed || c.population() == 0) {
            return;
        }
        Strategy s = c.strategy;
        int pop = c.population();
        // Богатый город строит больше за месяц
        boolean rich = c.spec().money && c.money > 24 * Math.max(1, c.expenses);
        int actions = Math.min(rich ? 9 : 6, 1 + (int) ((pop / 150.0) * (0.4 + s.tempo)));
        double[] needs = needs(c);
        for (int k = 0; k < actions; k++) {
            Category top = null;
            double topScore = 0.12;
            Category pick = null;
            double pickScore = 0.12;
            for (Category cat : Category.values()) {
                BuildingType t = c.catalog.typeFor(cat, c.epoch);
                if (cat == Category.ADMIN || t == null) {
                    continue;
                }
                double sc = needs[cat.ordinal()] * s.priority[cat.ordinal()];
                if (sc > topScore) {
                    topScore = sc;
                    top = cat;
                }
                if (sc > pickScore && affordable(c, t.costMaterials * 1.1, t.costMoney, true) && sustainable(c, t)) {
                    pickScore = sc;
                    pick = cat;
                }
            }
            if (pick == null) {
                break;
            }
            boolean jobsUrgent = c.workforce > 0 && c.unemployed > 0.15 * c.workforce && createsIncome(pick);
            if (top != pick && topScore > pickScore * 1.5 && !jobsUrgent) {
                // Важное здание пока не по карману — копим на него, а не тратим на мелочи.
                break;
            }
            BuildingType t = pickVariant(c, c.catalog.typeFor(pick, c.epoch));
            int[] site = findSite(c, t);
            if (site == null) {
                extendRoads(c, false, pick == Category.FOOD ? Zones.FARM : pick == Category.INDUSTRY ? Zones.INDUSTRIAL : -1);
                break;
            }
            double extra = siteExtraMaterials(c, t, site[0], site[1]);
            if (!affordable(c, t.costMaterials + extra, t.costMoney, true)) {
                break;
            }
            pay(c, t.costMaterials + extra, t.costMoney);
            c.addBuilding(t, site[0], site[1], false);
            // Подходящая зона ещё не освоена — тянем туда дорогу, чтобы следующие стройки шли уже там
            int want = pick == Category.FOOD ? Zones.FARM : pick == Category.INDUSTRY ? Zones.INDUSTRIAL : -1;
            if (want >= 0 && c.epoch.ordinal() >= Epoch.MEDIEVAL.ordinal()) {
                int got = Zones.of(c, site[0] + t.w / 2, site[1] + t.h / 2);
                boolean ok = got == want || (want == Zones.INDUSTRIAL && got == Zones.INDUSTRIAL_EDGE);
                if (!ok && c.rng.chance(0.6)) {
                    extendRoads(c, false, want);
                }
            }
            needs[pick.ordinal()] *= 0.35;
        }
        if (c.avgCongestion > 0.75 && c.rng.chance(0.08 + 0.3 * s.roadInvestment)) {
            extendRoads(c, true);
        }
    }

    // ------------------------------------------------------------------ Потребности

    static double[] needs(City c) {
        double[] n = new double[Category.COUNT];
        EpochSpec es = c.spec();
        int pop = Math.max(1, c.population());
        int housingFree = 0;
        int vacancies = 0;
        double[] capAll = new double[Category.COUNT];
        double foodCapacity = 0;
        double milStrength = 0;
        int prisonFree = 0;
        int schoolFree = 0;
        double plannedKnowledge = 0;
        for (Building b : c.buildings) {
            BuildingType t = c.type(b);
            boolean done = b.operating();
            if (t.residents > 0) {
                housingFree += t.residents - (done ? b.residents : 0);
            }
            if (t.jobs > 0) {
                vacancies += Math.max(0, t.jobs - (done ? b.workers : 0));
            }
            capAll[t.category.ordinal()] += t.capacity;
            // урожай — с учётом того, сколько работников на ферме на самом деле
            foodCapacity += t.food * b.terrainBonus * (done ? Math.max(0.15, Services.staffing(b, t)) : 0.7);
            if (!done) {
                plannedKnowledge += t.knowledge * 0.6;
            }
            switch (t.category) {
                case MILITARY -> milStrength += t.strength * (done ? Math.max(0.5, Services.staffing(b, t)) : 0.5);
                case PRISON -> prisonFree += Math.max(0, t.capacity - b.users);
                case EDUCATION -> schoolFree += Math.max(0, t.capacity - b.users);
                default -> { }
            }
        }
        double growth = pop * 0.08 + 4;
        n[Category.HOUSING.ordinal()] = clamp((c.homeless + growth - housingFree) / (pop * 0.08 + 4), 0, 2);
        // Работы и так не хватает — новые дома только умножат безработных
        double unempRate = c.workforce > 0 ? (double) c.unemployed / c.workforce : 0;
        if (unempRate > 0.1 && c.homeless < pop * 0.03) {
            n[Category.HOUSING.ordinal()] *= Math.max(0.2, 1 - (unempRate - 0.1) * 5);
        }

        double cons = pop * 0.9;
        if (!es.money) {
            foodCapacity += c.unemployed * 0.75;
        }
        double stockMonths = c.food / Math.max(1, cons);
        double food = clamp((cons * 1.15 - foodCapacity * 0.9) / (cons * 0.15 + 2), 0, 2);
        if (stockMonths < 3) {
            food += 0.5;
        }
        n[Category.FOOD.ordinal()] = clamp(food, 0, 2);

        double jobGap = c.unemployed - vacancies;
        double needJobs = clamp(jobGap / (pop * 0.05 + 3), 0, 1.5);
        double matTarget = 60 + pop * 0.6;
        double typicalCost = 0;
        int typeCount = 0;
        for (Category cat : Category.values()) {
            BuildingType t = c.catalog.typeFor(cat, c.epoch);
            if (t != null && cat != Category.ADMIN) {
                typicalCost += t.costMaterials;
                typeCount++;
            }
        }
        typicalCost = typeCount == 0 ? 10 : typicalCost / typeCount;
        double shortage = c.materials < typicalCost * 2 ? 1.0 : c.materials < matTarget ? 0.6 : 0;
        n[Category.INDUSTRY.ordinal()] = clamp(needJobs * 0.6 + shortage + (es.money ? 0.15 : 0), 0, 2);

        double[] uncov = new double[Category.COUNT];
        double[] capShort = new double[Category.COUNT];
        for (Category cat : Category.values()) {
            if (cat.isService()) {
                uncov[cat.ordinal()] = uncoveredByTime(c, cat);
                capShort[cat.ordinal()] = clamp(1 - capAll[cat.ordinal()] / pop, 0, 1);
            }
        }
        n[Category.COMMERCE.ordinal()] = clamp((pop - capAll[Category.COMMERCE.ordinal()]) / (pop * 0.3 + 20), 0, 1.5)
                + 0.5 * uncov[Category.COMMERCE.ordinal()] + needJobs * 0.3;
        n[Category.FINANCE.ordinal()] = pop > 150
                ? clamp((pop - capAll[Category.FINANCE.ordinal()]) / (pop * 0.5 + 50), 0, 1.2)
                        + 0.3 * uncov[Category.FINANCE.ordinal()] : 0;
        n[Category.LEISURE.ordinal()] = clamp((pop - capAll[Category.LEISURE.ordinal()]) / (pop * 0.3 + 20), 0, 1.5)
                + 0.4 * uncov[Category.LEISURE.ordinal()];
        if (c.epoch.ordinal() >= Epoch.INDUSTRIAL.ordinal()) {
            double stress = 0;
            for (int d = 0; d < c.popD.length; d++) {
                stress += c.popD[d] * (c.pollution[d] + c.noise[d]) * (1 - .8 * c.coverage(Category.LEISURE, d));
            }
            n[Category.LEISURE.ordinal()] += Math.min(.65, stress / Math.max(1, pop) * .55);
        }
        n[Category.HEALTH.ordinal()] = 1.3 * uncov[Category.HEALTH.ordinal()] + 0.8 * capShort[Category.HEALTH.ordinal()];
        n[Category.POLICE.ordinal()] = 0.8 * uncov[Category.POLICE.ordinal()] + 0.5 * capShort[Category.POLICE.ordinal()]
                + c.avgCrime * 3;
        n[Category.FIRE.ordinal()] = Double.isNaN(es.serviceMinutes(Category.FIRE)) ? 0
                : (1.3 * uncov[Category.FIRE.ordinal()] + 0.4 * capShort[Category.FIRE.ordinal()])
                        * Math.min(1, c.buildings.size() / 20.0);
        double threat = 8 + pop * 0.08;
        double raidRisk = Math.min(1, es.raidRate * 300);
        n[Category.MILITARY.ordinal()] = clamp((threat - milStrength) / threat, 0, 1) * 0.8 * raidRisk
                + (c.avgCrime > 0.12 ? 0.3 : 0) + (c.avgHappiness < 0.4 && pop > 50 ? 0.2 : 0);
        n[Category.PRISON.ordinal()] = c.criminals > 3 ? clamp((c.criminals - prisonFree) / (c.criminals + 5.0), 0, 1) : 0;

        int kids = 0;
        int schoolAge = es.schoolAge * 12;
        int workAge = es.workAge * 12;
        for (int i = 0; i < c.agents.count; i++) {
            if (c.agents.alive(i) && c.agents.ageMonths[i] >= schoolAge && c.agents.ageMonths[i] < workAge) {
                kids++;
            }
        }
        double unschooled = kids == 0 ? 0 : clamp((kids - c.students - schoolFree) / (double) (kids + 5), 0, 1);
        double remaining = es.knowledgeThreshold - c.knowledgeEpoch;
        double urgency;
        if (remaining <= 0) {
            urgency = 0.1;
        } else {
            int monthsLeft = Math.max(12, c.settings.epochMonths() - c.monthsInEpoch());
            double rate = c.lastKnowledgeRate + plannedKnowledge;
            urgency = clamp(remaining / Math.max(1, rate * monthsLeft * 0.7), 0, 1.5);
        }
        n[Category.EDUCATION.ordinal()] = unschooled * 0.7 + urgency * (pop > 15 ? 1 : 0.3);

        // Вывоз мусора: важен, когда город вырос и есть служба в эпохе
        n[Category.SANITATION.ordinal()] = (0.9 * uncov[Category.SANITATION.ordinal()]
                + 0.4 * capShort[Category.SANITATION.ordinal()]) * clamp((pop - 80) / 400.0, 0, 1);
        // Парковки — пропорционально числу машин в городе
        double cars = cars(c);
        // Пробки из-за машин у обочин подстёгивают стройку парковок
        n[Category.PARKING.ordinal()] = cars < 15 ? 0
                : clamp((cars - capAll[Category.PARKING.ordinal()]) / (cars * 0.35 + 15), 0, 1.3)
                        * (1 + Math.min(1, c.avgCongestion * 1.5));

        // Условия перехода в новую эпоху: чего не хватает — то и строим в первую очередь
        if (Progress.healthCoverage(c) < es.minHealth) {
            n[Category.HEALTH.ordinal()] += 0.9;
        }
        double employment = c.workforce == 0 ? 1 : c.employed / (double) c.workforce;
        if (employment < es.minEmployment + 0.03) {
            n[Category.INDUSTRY.ordinal()] += 0.6;
            n[Category.COMMERCE.ordinal()] += 0.6;
            n[Category.LEISURE.ordinal()] += 0.2;
            n[Category.HOUSING.ordinal()] *= 0.3;
        }
        if (c.avgCrime > es.maxCrime * 0.8) {
            n[Category.POLICE.ordinal()] += 0.8;
        }
        // Нехватка рабочих рук: новые здания с рабочими местами всё равно некому укомплектовать.
        double labor = clamp((c.unemployed + pop * 0.04 + 2) / Math.max(1.0, vacancies), 0.15, 1);
        for (Category cat : Category.values()) {
            BuildingType t = c.catalog.typeFor(cat, c.epoch);
            if (t != null && t.jobs > 0 && cat != Category.INDUSTRY && cat != Category.FOOD) {
                n[cat.ordinal()] *= labor;
            }
        }
        if (labor < 0.5) {
            n[Category.INDUSTRY.ordinal()] *= Math.max(0.3, labor * 2);
        }
        return n;
    }

    /** Доля жителей с личной машиной по эпохам. */
    private static final double[] CAR_OWNERSHIP = {0, 0, 0.05, 0.16, 0.26};

    /** Сколько машин в городе (жители × доля владельцев в эпохе). */
    static double cars(City c) {
        return c.population() * CAR_OWNERSHIP[c.epoch.ordinal()];
    }

    /**
     * Перестройка при апгрейде: поля, оказавшиеся в разросшемся центре, становятся парком,
     * а производство посреди жилых кварталов — торговым центром. Новые фермы и заводы
     * город построит уже в своих зонах.
     */
    private static BuildingType rezone(City c, Building b, BuildingType old, BuildingType next) {
        if (c.epoch.ordinal() < Epoch.INDUSTRIAL.ordinal()) {
            return next;
        }
        int zone = Zones.of(c, b.x + old.w / 2, b.y + old.h / 2);
        Category to = null;
        if (old.category == Category.FOOD && zone == Zones.CORE) {
            to = Category.LEISURE;
        } else if (old.category == Category.FOOD && (zone == Zones.INDUSTRIAL || zone == Zones.INDUSTRIAL_EDGE)) {
            to = Category.INDUSTRY;
        } else if (old.category == Category.INDUSTRY && (zone == Zones.CORE || zone == Zones.RESIDENTIAL)) {
            to = Category.COMMERCE;
        } else if (old.category == Category.INDUSTRY && zone == Zones.FARM) {
            to = Category.FOOD;
        }
        if (to == null) {
            return next;
        }
        BuildingType nt = c.catalog.typeFor(to, c.epoch);
        if (nt == null || nt.w != old.w || nt.h != old.h) {
            return next;
        }
        String why = to == Category.LEISURE ? "город разросся: на месте полей — "
                : to == Category.COMMERCE ? "производство вынесено из жилых кварталов, на его месте — "
                : to == Category.FOOD ? "мастерская в сельской округе уступила место хозяйству: "
                : "поле в промзоне застроено: ";
        c.event("upgrade", why + nt.name, b.x, b.y, 0);
        return nt;
    }

    /** Случайный внешний вариант типа (та же функция, другая модель). */
    static BuildingType pickVariant(City c, BuildingType t) {
        List<BuildingType> v = c.catalog.variants(t);
        return v.size() <= 1 ? t : v.get(c.rng.nextInt(v.size()));
    }

    /** Доля населения вне зоны доезда службы — по всем зданиям категории, включая строящиеся. */
    private static double uncoveredByTime(City c, Category cat) {
        int pop = c.population();
        double thr = c.spec().serviceMinutes(cat);
        if (pop == 0 || Double.isNaN(thr)) {
            return 0;
        }
        int dc = c.districts.count;
        List<Building> list = c.byCat[cat.ordinal()];
        double sum = 0;
        for (int d = 0; d < dc; d++) {
            if (c.popD[d] == 0) {
                continue;
            }
            float best = City.INF;
            for (Building b : list) {
                if (b.district >= 0) {
                    best = Math.min(best, c.travel[b.district * dc + d]);
                }
            }
            double cov = best <= thr ? 1 : best < 2 * thr ? (2 * thr - best) / thr : 0;
            sum += c.popD[d] * (1 - cov);
        }
        return sum / pop;
    }

    private static double clamp(double v, double lo, double hi) {
        return Math.max(lo, Math.min(hi, v));
    }

    // ------------------------------------------------------------------ Деньги и материалы

    static boolean affordable(City c, double mats, double money, boolean keepReserve) {
        double reserve = keepReserve ? c.strategy.reserve : 0;
        if (c.materials * (1 - reserve) < mats) {
            return false;
        }
        if (c.spec().money && money > 0) {
            double free = c.money - Math.max(0, c.money) * reserve;
            return free >= money;
        }
        return true;
    }

    /** Хватит ли бюджета содержать ещё одно здание (дефицит допустим, только если казна его выдержит). */
    static boolean createsIncome(Category cat) {
        return cat == Category.FOOD || cat == Category.INDUSTRY || cat == Category.COMMERCE || cat == Category.HOUSING
                || cat == Category.PARKING;
    }

    static boolean sustainable(City c, BuildingType t) {
        if (!c.spec().money || t.upkeep <= 0 || createsIncome(t.category)) {
            return true;
        }
        double net = c.income - c.expenses - t.upkeep;
        return net >= 0 || c.money > 36 * (c.expenses - c.income + t.upkeep);
    }

    static void pay(City c, double mats, double money) {
        c.materials -= mats;
        if (c.spec().money) {
            c.money -= money;
        }
    }

    // ------------------------------------------------------------------ Участки

    private static double siteExtraMaterials(City c, BuildingType t, int x, int y) {
        double extra = 0;
        for (int yy = y; yy < y + t.h; yy++) {
            for (int xx = x; xx < x + t.w; xx++) {
                byte ter = c.map.terrain[c.map.idx(xx, yy)];
                if (ter == Tiles.FOREST) {
                    extra += 2;
                } else if (ter == Tiles.HILL) {
                    extra += t.costMaterials * 0.08;
                }
            }
        }
        return extra;
    }

    // Направление длинной стороны квартала постоянно для карты, в том числе после загрузки.
    static int spacing(City c, boolean alongX) {
        int layout = Zones.blockLayout(c);
        int base = c.strategy.roadSpacing;
        if (layout == 0) return base;
        return (layout == 1) == alongX ? base + 1 : Math.max(3, base - 1);
    }

    private static boolean intersectsGrid(City c, int x, int y, int w, int h) {
        int sx = spacing(c, true), sy = spacing(c, false);
        for (int xx = x; xx < x + w; xx++) {
            if (Math.floorMod(xx - c.gridX, sx) == 0) {
                return true;
            }
        }
        for (int yy = y; yy < y + h; yy++) {
            if (Math.floorMod(yy - c.gridY, sy) == 0) {
                return true;
            }
        }
        return false;
    }

    static int[] findSite(City c, BuildingType t) {
        RoadNetwork r = c.roads;
        if (r.n == 0) {
            return null;
        }
        Rng rng = c.rng;
        CityMap map = c.map;
        int[] best = null;
        double bestScore = -1e18;
        // Фермам и производству ищем участок тщательнее: подходящая зона может быть на окраине
        int tries = t.category == Category.FOOD || t.category == Category.INDUSTRY || t.category == Category.SANITATION
                ? SITE_TRIES * 2 : SITE_TRIES;
        // Равномерно просматриваем сеть вместо повторной проверки одних и тех же улиц.
        int offset = rng.nextInt(r.n);
        for (int k = 0; k < tries; k++) {
            int tile = r.tileOfNode[(offset + k * r.n / Math.min(tries, r.n)) % r.n];
            if (Tiles.highway(map.roadKind[tile])) {
                continue; // от трассы к зданию не подъехать
            }
            int rx = map.x(tile);
            int ry = map.y(tile);
            int x0;
            int y0;
            switch (rng.nextInt(4)) {
                case 0 -> {
                    x0 = rx + 1;
                    y0 = ry - rng.nextInt(t.h);
                }
                case 1 -> {
                    y0 = ry + 1;
                    x0 = rx - rng.nextInt(t.w);
                }
                case 2 -> {
                    x0 = rx - t.w;
                    y0 = ry - rng.nextInt(t.h);
                }
                default -> {
                    y0 = ry - t.h;
                    x0 = rx - rng.nextInt(t.w);
                }
            }
            if (!map.rectBuildable(x0, y0, t.w, t.h) || intersectsGrid(c, x0, y0, t.w, t.h)) {
                continue;
            }
            if (Zones.forbidden(c, t.category, x0 + t.w / 2, y0 + t.h / 2)) {
                continue;
            }
            int d = c.districts.of(tile);
            double score = siteScore(c, t, x0, y0, d) + rng.nextDouble() * 0.05;
            if (score > bestScore) {
                bestScore = score;
                best = new int[] {x0, y0};
            }
        }
        return best;
    }

    private static double siteScore(City c, BuildingType t, int x0, int y0, int d) {
        Strategy s = c.strategy;
        double half = Math.max(c.map.w, c.map.h) / 2.0;
        double dist = (Math.abs(x0 + t.w / 2.0 - c.centerX) + Math.abs(y0 + t.h / 2.0 - c.centerY)) / half;
        double score = -dist * (0.3 + 1.5 * s.compact);
        int radius = 2 + (int) Math.round(6 * s.industryDistance);
        // Зонирование: промзона и сельхозугодья в своих секторах, центр — смешанный
        int zone = Zones.of(c, x0 + t.w / 2, y0 + t.h / 2);
        double zk = ZONE_STRENGTH[c.epoch.ordinal()];
        score += zk * Zones.affinity(t.category, zone, s.industryDistance);
        if (t.category == Category.FOOD) {
            score -= 1.2 * c.pollution[Math.max(0, d)];
        }
        // Плотность: не лепить здания вплотную, оставлять дворы и зелень
        double crowd = crowding(c, x0, y0, t.w, t.h);
        score -= crowd * (t.category == Category.HOUSING ? 0.5 : 1.1);
        switch (t.category) {
            case HOUSING -> {
                score += frontage(c, x0, y0);
                if (near(c, x0, y0, t.w, t.h, Category.INDUSTRY, radius)) {
                    score -= 1.6 * s.industryDistance;
                }
                score += 0.8 * s.parksNearHousing * c.coverage(Category.LEISURE, d);
                score += 0.8 * s.servicesNearHousing * (c.coverage(Category.HEALTH, d)
                        + c.coverage(Category.POLICE, d) + c.coverage(Category.EDUCATION, d)) / 3;
                score += .5 * c.coverage(Category.COMMERCE, d);
                score -= .9 * c.pollution[d] + .86 * c.noise[d];
            }
            case INDUSTRY -> {
                if (near(c, x0, y0, t.w, t.h, Category.HOUSING, radius)) {
                    score -= 1.2 * s.industryDistance;
                }
                score += (c.terrainBonus(t, x0, y0) - 1) * 1.5;
            }
            case FOOD -> {
                score += (c.terrainBonus(t, x0, y0) - 1) * 2.0;
                if (near(c, x0, y0, t.w, t.h, Category.INDUSTRY, 3)) {
                    score -= 0.4;
                }
            }
            case PRISON -> score += dist * 0.6;
            case LEISURE -> score += Math.min(1, c.popD[d] / 45.0)
                    * (c.noise[d] + c.pollution[d]) * (1 + s.parksNearHousing);
            case COMMERCE -> score += Math.min(1, c.popD[d] / 50.0) * (1 - c.coverage(Category.COMMERCE, d));
            case PARKING -> {
                if (near(c, x0, y0, t.w, t.h, Category.COMMERCE, 3) || near(c, x0, y0, t.w, t.h, Category.FINANCE, 3)) {
                    score += 0.8;
                }
                if (near(c, x0, y0, t.w, t.h, Category.PARKING, 4)) {
                    score -= 1.0;
                }
            }
            default -> { }
        }
        if (t.category.isService()) {
            score += 2.5 * coverageGain(c, t.category, d);
        }
        return score;
    }

    // Продолжать ряд домов на одной стороне улицы. Особенно ценны пропуски между домами.
    static double frontage(City c, int x, int y) {
        CityMap m = c.map;
        double best = 0;
        for (int dir = 0; dir < 4; dir++) {
            int dx = Tiles.DX[dir], dy = Tiles.DY[dir];
            int rx = x + dx, ry = y + dy;
            if (!m.inside(rx, ry) || m.road[m.idx(rx, ry)] == 0 || Tiles.highway(m.roadKind[m.idx(rx, ry)])) continue;
            int count = 0;
            for (int sign = -1; sign <= 1; sign += 2) {
                int nx = x + sign * dy, ny = y + sign * dx;
                if (!m.inside(nx, ny) || !m.inside(nx + dx, ny + dy)
                        || m.road[m.idx(nx + dx, ny + dy)] == 0) continue;
                int id = m.buildingAt[m.idx(nx, ny)];
                if (id >= 0 && c.type(c.building(id)).category == Category.HOUSING) count++;
            }
            best = Math.max(best, count * (0.22 + 0.26 * c.strategy.compact));
        }
        return best;
    }

    private static final double[] ZONE_STRENGTH = {0.8, 1.0, 1.0, 1.0, 1.0};

    /** Доля занятых клеток в кольце вокруг участка. */
    private static double crowding(City c, int x, int y, int w, int h) {
        CityMap map = c.map;
        int busy = 0;
        int all = 0;
        for (int yy = y - 1; yy <= y + h; yy++) {
            for (int xx = x - 1; xx <= x + w; xx++) {
                if (xx >= x && xx < x + w && yy >= y && yy < y + h) {
                    continue;
                }
                if (!map.inside(xx, yy)) {
                    continue;
                }
                all++;
                if (map.buildingAt[map.idx(xx, yy)] >= 0) {
                    busy++;
                }
            }
        }
        return all == 0 ? 0 : busy / (double) all;
    }

    /** Доля населения, которая получит службу, если поставить здание в квартале d. */
    private static double coverageGain(City c, Category cat, int d) {
        int pop = c.population();
        if (pop == 0 || d < 0) {
            return 0;
        }
        double thr = c.spec().serviceMinutes(cat);
        if (Double.isNaN(thr)) {
            return 0;
        }
        int dc = c.districts.count;
        double gain = 0;
        for (int o = 0; o < dc; o++) {
            if (c.popD[o] == 0) {
                continue;
            }
            float t = c.travel[d * dc + o];
            if (t <= thr) {
                gain += c.popD[o] * (1 - c.coverage(cat, o));
            }
        }
        return gain / pop;
    }

    private static boolean near(City c, int x, int y, int w, int h, Category cat, int r) {
        for (Building b : c.byCat[cat.ordinal()]) {
            int dx = Math.max(0, Math.max(b.x - (x + w - 1), x - (b.x + b.w - 1)));
            int dy = Math.max(0, Math.max(b.y - (y + h - 1), y - (b.y + b.h - 1)));
            if (Math.max(dx, dy) <= r) {
                return true;
            }
        }
        return false;
    }

    // ------------------------------------------------------------------ Дороги

    static void extendRoads(City c, boolean towardCongestion) {
        extendRoads(c, towardCongestion, -1);
    }

    /** @param towardZone зона, в сторону которой выгодно тянуть дорогу (или −1) */
    static void extendRoads(City c, boolean towardCongestion, int towardZone) {
        RoadNetwork r = c.roads;
        if (r.n == 0) {
            return;
        }
        CityMap map = c.map;
        Rng rng = c.rng;
        Strategy s = c.strategy;
        int sx = spacing(c, true), sy = spacing(c, false);
        boolean bridges = c.epoch.ordinal() >= Epoch.MEDIEVAL.ordinal();
        double half = Math.max(map.w, map.h) / 2.0;
        List<Integer> bestPath = null;
        double bestScore = -1e18;
        for (int k = 0; k < ROAD_TRIES; k++) {
            int tile = r.tileOfNode[rng.nextInt(r.n)];
            int x = map.x(tile);
            int y = map.y(tile);
            for (int dir = 0; dir < 4; dir++) {
                if (!Tiles.connects(map.roadKind[tile], dir)) {
                    continue; // вбок с магистрали улицу не вывести
                }
                int dx = Tiles.DX[dir];
                int dy = Tiles.DY[dir];
                int sp = dx != 0 ? sx : sy;
                boolean onLine = dx != 0 ? Math.floorMod(y - c.gridY, sy) == 0 : Math.floorMod(x - c.gridX, sx) == 0;
                if (!onLine) {
                    continue;
                }
                List<Integer> path = new ArrayList<>();
                int water = 0;
                int xx = x + dx;
                int yy = y + dy;
                boolean connects = false;
                while (path.size() < sp && map.inside(xx, yy)) {
                    int i = map.idx(xx, yy);
                    if (map.road[i] > 0) {
                        // в магистраль сбоку не врезаться: связь только через развязку
                        connects = Tiles.connects(map.roadKind[i], (dir + 2) & 3);
                        break;
                    }
                    if (!map.roadable(i, bridges) || map.railAt(i) && (dir & 1) == map.railAxis) {
                        break;
                    }
                    if (map.terrain[i] == Tiles.WATER) {
                        water++;
                    }
                    path.add(i);
                    xx += dx;
                    yy += dy;
                }
                if (path.isEmpty()) {
                    continue;
                }
                int end = path.get(path.size() - 1);
                // Соседняя улица может оказаться ровно за пределом шага.
                if (map.inside(xx, yy) && map.road[map.idx(xx, yy)] > 0) {
                    connects = Tiles.connects(map.roadKind[map.idx(xx, yy)], (dir + 2) & 3);
                }
                double dist = (Math.abs(map.x(end) - c.centerX) + Math.abs(map.y(end) - c.centerY)) / half;
                double score = -dist * (0.3 + 1.5 * s.compact) + path.size() * 0.04 - water * 0.35
                        + (connects ? 0.85 : path.size() < sp ? -0.5 : 0) + rng.nextDouble() * 0.05;
                if (towardCongestion) {
                    score += 3 * Math.min(2, c.congestion[tile]);
                }
                if (towardZone >= 0) {
                    int z = Zones.of(c, map.x(end), map.y(end));
                    if (z == towardZone) {
                        score += 2.5 + dist * (0.3 + 1.5 * s.compact);
                    }
                }
                if (score > bestScore) {
                    bestScore = score;
                    bestPath = path;
                }
            }
        }
        if (bestPath == null) {
            return;
        }
        int level = c.epoch.roadLevel();
        RoadSpec spec = c.catalog.road(level);
        double mats = 0;
        double money = 0;
        for (int i : bestPath) {
            double mult = map.terrain[i] == Tiles.WATER ? 4 : 1;
            mats += spec.costMaterials * mult;
            money += spec.costMoney * mult;
        }
        if (!affordable(c, mats, money, false)) {
            return;
        }
        pay(c, mats, money);
        for (int i : bestPath) {
            c.setRoad(i, level);
        }
    }

    // ------------------------------------------------------------------ Стройки и апгрейды

    private static void completeWork(City c) {
        for (Building b : c.buildings) {
            if (b.state == Building.ACTIVE || c.tick < b.stateUntil) {
                continue;
            }
            BuildingType t = c.type(b);
            if (b.state == Building.CONSTRUCTING) {
                b.state = Building.ACTIVE;
                c.markBuilding(b);
                boolean first = !c.typesSeen.get(t.index);
                c.typesSeen.set(t.index);
                if (first || (t.category != Category.HOUSING && t.category != Category.FOOD
                        && t.category != Category.INDUSTRY)) {
                    c.event("build", "построено: " + t.name, b.x, b.y, first ? 1 : 0);
                }
            } else if (b.state == Building.UPGRADING) {
                int next = t.upgradeIndex();
                b.state = Building.ACTIVE;
                b.upgradeAt = -1;
                if (next >= 0) {
                    BuildingType nt = pickVariant(c, rezone(c, b, t, c.catalog.type(next)));
                    b.type = nt.index;
                    if (nt.category != t.category) {
                        c.rebuildCategoryLists(); // категория сменилась: порядок как при загрузке
                    }
                    b.terrainBonus = (float) c.terrainBonus(nt, b.x, b.y);
                    boolean first = !c.typesSeen.get(nt.index);
                    c.typesSeen.set(nt.index);
                    if (first || nt.category != Category.HOUSING) {
                        c.event("upgrade", t.name + " → " + nt.name, b.x, b.y, first ? 1 : 0);
                    }
                    int after = nt.upgradeIndex();
                    if (after >= 0 && c.catalog.type(after).epoch.ordinal() <= c.epoch.ordinal()) {
                        b.upgradeAt = c.tick + 1 + c.rng.nextInt(12);
                    }
                }
                c.markBuilding(b);
            }
        }
    }

    private static void startUpgrades(City c) {
        for (Building b : c.buildings) {
            if (b.upgradeAt < 0 || c.tick < b.upgradeAt || b.state != Building.ACTIVE) {
                continue;
            }
            int next = c.type(b).upgradeIndex();
            if (next < 0) {
                b.upgradeAt = -1;
                continue;
            }
            BuildingType nt = c.catalog.type(next);
            if (nt.epoch.ordinal() > c.epoch.ordinal()) {
                b.upgradeAt = -1;
                continue;
            }
            double mats = nt.costMaterials * 0.4;
            double money = nt.costMoney * 0.4;
            boolean cushion = !c.spec().money || c.money - money >= 6 * c.expenses;
            if (cushion && affordable(c, mats, money, false)) {
                pay(c, mats, money);
                b.state = Building.UPGRADING;
                b.stateUntil = c.tick + Math.max(1, nt.buildMonths / 2);
                c.markBuilding(b);
            } else {
                b.upgradeAt = c.tick + 3;
            }
        }
    }

    private static void upgradeRoads(City c) {
        CityMap map = c.map;
        int level = c.epoch.roadLevel();
        RoadSpec spec = c.catalog.road(level);
        for (int i = 0; i < map.size(); i++) {
            int at = map.roadUpgradeAt[i];
            if (at < 0 || c.tick < at) {
                continue;
            }
            if (map.road[i] == 0 || map.road[i] >= level) {
                map.roadUpgradeAt[i] = -1;
                continue;
            }
            double mult = map.terrain[i] == Tiles.WATER ? 3 : 0.6;
            if (affordable(c, spec.costMaterials * mult, spec.costMoney * mult, false)) {
                pay(c, spec.costMaterials * mult, spec.costMoney * mult);
                c.setRoad(i, level);
                map.roadUpgradeAt[i] = -1;
            } else {
                map.roadUpgradeAt[i] = c.tick + 3;
            }
        }
    }
}
