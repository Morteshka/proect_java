package ru.citysim.simulation;

import ru.citysim.model.Category;
import ru.citysim.model.catalog.BuildingType;
import ru.citysim.model.catalog.EpochSpec;
import ru.citysim.model.world.Building;

/** Очки знаний и проверка порога эпохи (знания + благополучие + население, удержание N месяцев). */
final class Progress {

    private Progress() { }

    static void run(City c) {
        EpochSpec es = c.spec();
        double k = 0;
        for (Building b : c.buildings) {
            if (!b.operating()) {
                continue;
            }
            BuildingType t = c.type(b);
            if (t.knowledge == 0) {
                continue;
            }
            double staff = Services.staffing(b, t);
            if (t.category == Category.EDUCATION) {
                double fill = Math.min(1, b.users / (double) Math.max(1, t.capacity));
                k += t.knowledge * staff * (0.35 + 0.65 * fill);
            } else {
                k += t.knowledge * staff;
            }
        }
        int pop = c.population();
        k += pop * 0.002;
        c.lastKnowledgeRate = k;
        c.knowledgeEpoch += k;
        c.knowledgeTotal += k;
        if (pop == 0 && !c.failed) {
            c.failed = true;
            c.failReason = "город вымер";
            c.event("extinct", "город вымер", c.centerX, c.centerY, 2);
            return;
        }
        if (c.thresholdReached) {
            return;
        }
        boolean ok = c.knowledgeEpoch >= es.knowledgeThreshold && c.avgHappiness >= es.wellbeingThreshold
                && pop >= es.minPopulation && stable(c, es);
        c.holdCounter = ok ? c.holdCounter + 1 : 0;
        if (c.holdCounter >= es.holdMonths) {
            c.thresholdReached = true;
            c.thresholdTick = c.tick;
            String text = c.epoch.isLast() ? "город достиг процветания современной эпохи"
                    : "город готов к новой эпохе: знаний, людей и порядка хватает для перехода";
            c.event("threshold", text, c.centerX, c.centerY, 2);
        }
    }

    /**
     * Город готов к новой эпохе, только если он устойчив: люди работают, медицина рядом, улицы
     * безопасны, есть еда, казна не в долгах, нет эпидемии и беспорядков.
     */
    static boolean stable(City c, EpochSpec es) {
        double employment = c.workforce == 0 ? 1 : c.employed / (double) c.workforce;
        return employment >= es.minEmployment && healthCoverage(c) >= es.minHealth && c.avgCrime <= es.maxCrime
                && c.foodOk && (!es.money || c.money >= 0)
                && c.tick > c.epidemicUntil && c.tick > c.riotUntil;
    }

    static double healthCoverage(City c) {
        double health = 0;
        int pop = 0;
        for (int d = 0; d < c.districts.count; d++) {
            health += c.popD[d] * c.coverage(Category.HEALTH, d);
            pop += c.popD[d];
        }
        return pop == 0 ? 0 : health / pop;
    }
}
