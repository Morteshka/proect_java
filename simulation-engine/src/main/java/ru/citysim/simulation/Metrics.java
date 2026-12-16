package ru.citysim.simulation;

import ru.citysim.model.Category;
import ru.citysim.model.catalog.EpochSpec;

/** Заполняет {@link MetricSample} за месяц и накопители фитнеса. */
final class Metrics {

    private Metrics() { }

    static void record(City c) {
        MetricSample s = c.sample;
        EpochSpec es = c.spec();
        s.tick = c.tick;
        s.epoch = c.epoch.ordinal();
        s.population = c.population();
        s.births = c.mBirths;
        s.deathsOld = c.mDeaths[City.CAUSE_OLD];
        s.deathsDisease = c.mDeaths[City.CAUSE_DISEASE];
        s.deathsCrime = c.mDeaths[City.CAUSE_CRIME];
        s.deathsOther = c.mDeaths[City.CAUSE_OTHER];
        s.deaths = s.deathsOld + s.deathsDisease + s.deathsCrime + s.deathsOther;
        s.immigrants = c.mImmigrants;
        s.emigrants = c.mEmigrants;
        s.happiness = c.avgHappiness;
        s.employment = c.workforce == 0 ? 0 : c.employed / (double) c.workforce;
        s.unemployed = c.unemployed;
        s.homeless = c.homeless;
        s.students = c.students;
        s.criminals = c.criminals;
        s.jailed = c.jailed;
        s.food = c.food;
        s.foodBalance = c.foodBalance;
        s.materials = c.materials;
        s.money = es.money ? c.money : 0;
        s.income = c.income;
        s.expenses = c.expenses;
        s.knowledge = c.knowledgeEpoch;
        s.knowledgeRate = c.lastKnowledgeRate;
        s.knowledgeThreshold = es.knowledgeThreshold;
        s.wellbeingThreshold = es.wellbeingThreshold;
        s.congestion = c.avgCongestion;
        s.pollution = c.avgPollution;
        s.crime = c.avgCrime;
        double health = 0;
        int pop = 0;
        for (int d = 0; d < c.districts.count; d++) {
            health += c.popD[d] * c.coverage(Category.HEALTH, d);
            pop += c.popD[d];
        }
        s.healthCoverage = pop == 0 ? 0 : health / pop;
        s.buildings = c.buildings.size();
        s.roadTiles = c.roads.n;
        s.epidemic = c.tick <= c.epidemicUntil;
        s.riot = c.tick <= c.riotUntil ? (c.revolution ? 2 : 1) : 0;
        c.stats.add(c, s);
    }
}
