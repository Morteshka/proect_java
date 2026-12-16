package ru.citysim.simulation;

import java.util.LinkedHashMap;
import java.util.Map;
import ru.citysim.model.catalog.EpochSpec;

/**
 * Приспособленность города за эпоху:
 * fitness = w0·P + w1·S + w2·E + w3·G − w4·T − w5·C + прогресс,
 * где P — выживаемость, S — удовлетворённость, E — экономика (в первобытной — запасы),
 * G — экологичность, T — пробки, C — стоимость инфраструктуры. Веса зависят от эпохи
 * и умножаются на множители пользователя. Прогресс: до 0.8 за путь к порогу эпохи,
 * 1.0 + бонус за скорость, если порог взят.
 */
public final class Fitness {

    public static final String[] TERMS = {"P", "S", "E", "G", "T", "C"};
    public static final String[] TERM_TITLES = {"Выживаемость", "Удовлетворённость", "Экономика",
        "Экологичность", "Пробки", "Стоимость инфраструктуры"};

    public record Result(double fitness, double[] terms, double progress, boolean reached, boolean failed,
                         Map<String, Double> metrics) { }

    private Fitness() { }

    public static Result compute(City c, double[] weightMultipliers) {
        FitnessStats st = c.stats;
        EpochSpec es = c.spec();
        double[] w = es.weights.clone();
        if (weightMultipliers != null) {
            for (int k = 0; k < Math.min(w.length, weightMultipliers.length); k++) {
                w[k] *= Math.max(0, weightMultipliers[k]);
            }
        }
        int pop = c.population();
        double avgPop = Math.max(1, st.avgPopulation());

        double growth = Math.log(Math.max(1, pop) / (double) Math.max(10, st.startPop)) / Math.log(3);
        double deathRate = st.deaths / Math.max(1.0, st.popSum);
        double p = 0.6 * (clamp(growth, -1, 1) * 0.5 + 0.5) + 0.4 * (1 - clamp(deathRate * 20, 0, 1));
        double s = st.avgHappiness();
        double e;
        if (es.money) {
            double delta = c.money - st.startMoney;
            double moneyTerm = Math.tanh(delta / (avgPop * 5 + 100)) * 0.5 + 0.5;
            e = 0.5 * st.avgEmployment() + 0.5 * moneyTerm;
        } else {
            double foodTerm = clamp(c.food / Math.max(1, pop * 6.0), 0, 1);
            double matTerm = clamp(c.materials / Math.max(1, pop * 2.0), 0, 1);
            e = 0.5 * foodTerm + 0.3 * matTerm + 0.2 * st.avgEmployment();
        }
        double g = 1 - st.avgPollution();
        double t = clamp(st.avgCongestion() / 1.5, 0, 1);
        double cost = es.money && st.incomeSum() > 0 ? clamp(st.expensesSum() / st.incomeSum(), 0, 1)
                : es.money ? 1 : 0;
        double[] terms = {p, s, e, g, t, cost};
        double fitness = w[0] * p + w[1] * s + w[2] * e + w[3] * g - w[4] * t - w[5] * cost;

        double progress;
        if (c.thresholdReached) {
            int months = Math.max(1, c.thresholdTick - st.startTick);
            progress = 1.0 + 0.6 * (1 - clamp(months / (double) c.settings.epochMonths(), 0, 1));
        } else {
            progress = 0.8 * (0.6 * clamp(c.knowledgeEpoch / es.knowledgeThreshold, 0, 1)
                    + 0.2 * clamp(pop / (double) es.minPopulation, 0, 1)
                    + 0.2 * clamp(c.avgHappiness / es.wellbeingThreshold, 0, 1));
        }
        fitness += progress;
        if (c.failed) {
            fitness -= 1.5;
        }
        Map<String, Double> m = new LinkedHashMap<>();
        m.put("population", (double) pop);
        m.put("happiness", c.avgHappiness);
        m.put("knowledge", c.knowledgeEpoch);
        m.put("money", es.money ? c.money : 0);
        m.put("food", c.food);
        m.put("employment", st.avgEmployment());
        m.put("congestion", st.avgCongestion());
        m.put("pollution", st.avgPollution());
        m.put("crime", st.avgCrime());
        m.put("months", (double) st.months);
        m.put("buildings", (double) c.buildings.size());
        m.put("progress", progress);
        for (int k = 0; k < TERMS.length; k++) {
            m.put(TERMS[k], terms[k]);
        }
        return new Result(fitness, terms, progress, c.thresholdReached, c.failed, m);
    }

    private static double clamp(double v, double lo, double hi) {
        return Math.max(lo, Math.min(hi, v));
    }
}
