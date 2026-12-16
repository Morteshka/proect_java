package ru.citysim.simulation;

import ru.citysim.model.Category;
import ru.citysim.model.Rng;
import ru.citysim.model.catalog.BuildingType;
import ru.citysim.model.catalog.EpochSpec;
import ru.citysim.model.world.Agents;
import ru.citysim.model.world.Building;

/** Старение, болезни, смерть, рождения, приезд и отъезд жителей. */
final class Demography {

    private Demography() { }

    /** Параметр Гомперца: годовой риск смерти растёт в e^0.085 раз за год возраста. */
    private static final double GOMPERTZ_B = 0.085;

    static void run(City c) {
        Agents a = c.agents;
        EpochSpec es = c.spec();
        Rng rng = c.rng;
        boolean epidemic = c.tick <= c.epidemicUntil;
        double diseaseBase = es.diseaseRate * (epidemic ? 4.0 : 1.0);
        // Ожидаемая продолжительность жизни растёт с доступностью медицины (до +10 лет).
        double[] gompertzA = new double[11];
        for (int k = 0; k <= 10; k++) {
            double life = es.lifeExpectancy + k;
            gompertzA[k] = GOMPERTZ_B * Math.log(2) / (Math.exp(GOMPERTZ_B * life) - 1);
        }
        boolean famine = c.famineDeficit > 0;
        int fertileFrom = 16 * 12;
        int fertileTo = 42 * 12;
        // Матери с домом — для рождений.
        int n = a.count;
        for (int i = 0; i < n; i++) {
            if (!a.alive(i)) {
                continue;
            }
            a.ageMonths[i]++;
            if (a.has(i, Agents.JAILED)) {
                // В тюрьме тоже стареют и умирают, но не рожают.
                double ageY = a.ageMonths[i] / 12.0;
                if (rng.chance(gompertzA[0] * Math.exp(GOMPERTZ_B * ageY) / 12)) {
                    c.removeAgent(i, City.CAUSE_OLD);
                }
                continue;
            }
            Building home = c.building(a.home[i]);
            int d = home != null ? home.district : -1;
            double health = d >= 0 ? c.coverage(Category.HEALTH, d) : 0;
            double ageY = a.ageMonths[i] / 12.0;

            // Старость.
            double hazard = gompertzA[(int) Math.round(health * 10)] * Math.exp(GOMPERTZ_B * ageY) / 12;
            if (rng.chance(hazard)) {
                c.removeAgent(i, City.CAUSE_OLD);
                continue;
            }
            // Болезни.
            double crowd = 1;
            if (home != null) {
                BuildingType ht = c.type(home);
                crowd = ht.residents > 0 ? (double) home.residents / ht.residents : 1;
            } else {
                crowd = 1.6;
            }
            if (a.has(i, Agents.SICK)) {
                double death = 0.05 * (1 - 0.85 * health) * (ageY > 60 || ageY < 4 ? 1.8 : 1);
                if (rng.chance(death)) {
                    c.removeAgent(i, City.CAUSE_DISEASE);
                    continue;
                }
                if (rng.chance(0.35 + 0.45 * health)) {
                    a.set(i, Agents.SICK, false);
                }
            } else {
                double p = diseaseBase * (0.6 + 0.5 * Math.min(2.5, crowd)) * (1 - 0.4 * health) * sanitationRisk(c, d);
                if (rng.chance(p)) {
                    a.set(i, Agents.SICK, true);
                }
            }
            // Голод.
            if (famine && rng.chance(0.03 * Math.min(1, c.famineDeficit) * (ageY < 5 || ageY > 60 ? 2 : 1))) {
                c.removeAgent(i, City.CAUSE_OTHER);
                continue;
            }
            // Отъезд несчастных.
            if (a.happiness[i] < 0.22 && ageY >= 16 && rng.chance(0.015)) {
                c.removeAgent(i, City.CAUSE_EMIGRATION);
                continue;
            }
            // Рождения.
            if (home != null && a.has(i, Agents.FEMALE) && a.ageMonths[i] >= fertileFrom
                    && a.ageMonths[i] <= fertileTo && c.population() < c.settings.maxAgents()) {
                double housing = crowd > 1.25 ? 0.15 : crowd > 1.0 ? 0.45 : 1.0;
                double foodF = c.foodOk ? 1.0 : 0.25;
                double mood = 0.55 + 0.9 * a.happiness[i];
                if (rng.chance(es.birthRate * housing * foodF * mood)) {
                    int baby = a.spawn(0, rng.chance(0.5), home.id, a.happiness[i]);
                    home.residents++;
                    c.mBirths++;
                    if (baby >= n) {
                        // Новорождённый за пределом текущего прохода: в этом месяце не стареет.
                        continue;
                    }
                }
            }
        }
        immigrate(c, es);
    }

    /** Переселенцы приезжают, если в городе есть свободное жильё и он привлекателен. */
    private static void immigrate(City c, EpochSpec es) {
        int pop = c.population();
        if (pop == 0 || pop >= c.settings.maxAgents()) {
            return;
        }
        int free = 0;
        for (Building b : c.byCat[Category.HOUSING.ordinal()]) {
            if (b.operating()) {
                free += Math.max(0, c.type(b).residents - b.residents);
            }
        }
        double attract = c.avgHappiness - 0.36 + (c.foodOk ? 0.05 : -0.2);
        if (free <= 0 || attract <= 0) {
            return;
        }
        // Переселенцы едут за работой: при безработице поток иссякает
        double unemp = c.workforce > 0 ? (double) c.unemployed / c.workforce : 0;
        double jobs = Math.max(0.05, Math.min(1, 1 - (unemp - 0.06) * 6));
        double expected = es.immigration * (0.25 + c.strategy.immigration) * free * 0.12 * Math.min(1, attract * 5) * jobs;
        int cap = 2 + (int) (pop * 0.02);
        int count = Math.min(cap, (int) expected + (c.rng.chance(expected - Math.floor(expected)) ? 1 : 0));
        count = Math.min(count, c.settings.maxAgents() - pop);
        for (int k = 0; k < count; k++) {
            int age = (16 + c.rng.nextInt(20)) * 12 + c.rng.nextInt(12);
            c.agents.spawn(age, c.rng.chance(0.5), -1, (float) Math.max(0.4, c.avgHappiness));
            c.mImmigrants++;
        }
    }

    /** Без вывоза мусора болезни чаще (только там, где служба уже есть в эпохе). */
    static double sanitationRisk(City c, int d) {
        if (d < 0 || Double.isNaN(c.spec().serviceMinutes(Category.SANITATION))) {
            return 1;
        }
        return 1.25 - 0.4 * c.coverage(Category.SANITATION, d);
    }
}
