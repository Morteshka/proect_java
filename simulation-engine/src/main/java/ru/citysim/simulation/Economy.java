package ru.citysim.simulation;

import ru.citysim.model.Category;
import ru.citysim.model.catalog.BuildingType;
import ru.citysim.model.catalog.EpochSpec;
import ru.citysim.model.world.Building;
import ru.citysim.model.world.Tiles;

/**
 * Еда, материалы, деньги. В первобытной эпохе денег нет: только запасы еды и материалов,
 * а безработные кормятся собирательством. С Средних веков — налоги с зарплат, содержание
 * зданий и дорог, продажа излишков; банк увеличивает доход казны.
 */
final class Economy {

    private Economy() { }

    static void run(City c) {
        EpochSpec es = c.spec();
        int pop = c.population();
        double foodProd = 0;
        double matProd = 0;
        double wages = 0;
        double upkeep = 0;
        boolean finance = false;
        for (Building b : c.buildings) {
            if (!b.operating()) {
                continue;
            }
            BuildingType t = c.type(b);
            double staff = Services.staffing(b, t);
            foodProd += t.food * staff * b.terrainBonus;
            matProd += t.materials * staff * b.terrainBonus;
            wages += Math.max(0, b.workers) * t.wage;
            upkeep += t.upkeep;
            if (t.category == Category.FINANCE && staff > 0) {
                finance = true;
            }
        }
        if (!es.money) {
            foodProd += c.unemployed * 0.75;
            matProd += c.unemployed * 0.12;
        }
        if (c.tick <= c.epidemicUntil) {
            foodProd *= 0.9;
            matProd *= 0.9;
        }
        double foodCons = pop * 0.9;
        c.foodBalance = foodProd - foodCons;
        c.food += c.foodBalance;
        if (c.food < 0 && es.money && c.money > 0) {
            // Богатый город докупает еду у соседей втридорога.
            double price = Math.max(0.5, es.foodPrice) * 2;
            double buy = Math.min(-c.food, c.money / price);
            c.food += buy;
            c.money -= buy * price;
            c.foodImport = buy * price;
        } else {
            c.foodImport = 0;
        }
        if (c.food < 0) {
            boolean started = c.famineDeficit == 0;
            c.famineDeficit = -c.food / Math.max(1, foodCons);
            c.food = 0;
            c.foodOk = false;
            if (started && pop > 0) {
                c.event("famine", "голод: запасы еды кончились", c.centerX, c.centerY, 2);
            }
        } else {
            c.famineDeficit = 0;
            c.foodOk = true;
        }
        c.materials += matProd;

        double roadUpkeep = 0;
        if (es.money) {
            for (int i = 0; i < c.map.size(); i++) {
                int level = c.map.road[i];
                if (level > 0) {
                    roadUpkeep += c.catalog.road(level).upkeep
                            * (Tiles.highway(c.map.roadKind[i]) ? 2 : 1);
                }
            }
        }
        double foodCap = 200 + pop * 8.0;
        double matCap = 300 + pop * 4.0;
        // Излишки продаются соседям, но рынок не бездонный: остальное портится на складах.
        double exportCap = 40 + pop * 0.3;
        double sales = 0;
        if (es.money) {
            for (Building b : c.byCat[Category.AIRPORT.ordinal()]) if (b.operating()) {
                sales += Math.min(75, pop * .045) * Services.staffing(b, c.type(b));
            }
        }
        if (c.food > foodCap) {
            sales += Math.min(exportCap, c.food - foodCap) * es.foodPrice;
            c.food = foodCap;
        }
        if (c.materials > matCap) {
            sales += Math.min(exportCap, c.materials - matCap) * es.materialPrice;
            c.materials = matCap;
        }
        if (es.money && c.hwAxis >= 0) {
            // Транзит по магистрали: проезжие заправляются, едят и покупают в городе у съездов
            int exits = 0;
            for (int i = 0; i < c.map.size(); i++) {
                byte k = c.map.roadKind[i];
                if (k == Tiles.RK_EXIT_X || k == Tiles.RK_EXIT_Y) {
                    exits++;
                }
            }
            sales += Math.min(6, exits) * (4 + pop * 0.003) * es.materialPrice;
        }
        if (es.money && c.money < 100 + pop) {
            // Казна пуста — продаём часть запасов материалов сверх резерва.
            double reserve = 60 + pop * 0.6;
            double sell = Math.min(c.materials - reserve, c.materials * 0.2);
            if (sell > 0) {
                sales += sell * es.materialPrice;
                c.materials -= sell;
            }
        }
        if (es.money) {
            double finBoost = finance ? 0.3 * Math.min(1, c.capFactor[Category.FINANCE.ordinal()] + 0.2) : 0;
            double tax = wages * c.taxRate() * (1 + finBoost);
            double interest = finance && c.money > 0 ? Math.min(c.money * 0.002, 20 + pop * 0.2) : 0;
            c.income = tax + sales + interest;
            c.expenses = upkeep + roadUpkeep + c.foodImport;
            c.money += c.income - (c.expenses - c.foodImport);
            double monthly = Math.max(1, c.expenses + 0.02 * c.income);
            if (c.money < 0) {
                c.emergencyTax = Math.min(0.2, c.emergencyTax + 0.01);
            } else if (c.emergencyTax > 0) {
                c.emergencyTax = Math.max(0, c.emergencyTax - 0.005);
            } else if (c.money > 48 * monthly) {
                // Казна ломится от денег — копить незачем: город снижает налоги, жителям лучше
                if (c.emergencyTax == 0) {
                    c.event("tax", "казна полна — налоги снижены", c.centerX, c.centerY, 0);
                }
                c.emergencyTax = Math.max(-c.strategy.tax * 0.7, c.emergencyTax - 0.004);
            } else if (c.emergencyTax < 0 && c.money < 18 * monthly) {
                c.emergencyTax = Math.min(0, c.emergencyTax + 0.004);
            }
            double limit = -(300 + 6 * c.income + 2 * pop);
            if (c.money < limit) {
                c.bankruptMonths++;
                if (c.bankruptMonths == 6) {
                    c.event("debt", "казна в глубоких долгах", c.centerX, c.centerY, 2);
                }
                if (c.bankruptMonths >= 18) {
                    c.failed = true;
                    c.failReason = "банкротство";
                    c.event("bankrupt", "город обанкротился", c.centerX, c.centerY, 2);
                }
            } else {
                c.bankruptMonths = Math.max(0, c.bankruptMonths - 1);
            }
        } else {
            c.income = 0;
            c.expenses = 0;
        }
    }
}
