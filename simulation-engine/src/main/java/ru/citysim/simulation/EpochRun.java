package ru.citysim.simulation;

/**
 * Прогон одной особи через эпоху: копия стартового города, геном, свой seed,
 * не больше {@code epochMonths} месяцев (или до удержания порога).
 */
public final class EpochRun {

    private EpochRun() { }

    /** Готовит копию города для особи. */
    public static City prepare(City start, double[] genes, long seed) {
        City c = start.copy();
        c.setGenome(genes);
        c.reseed(seed);
        c.resetStats();
        return c;
    }

    /** true — прогон эпохи для этого города закончен (порог, провал или срок). */
    public static boolean finished(City c, boolean stopAtThreshold) {
        if (c.failed) {
            return true;
        }
        if (stopAtThreshold && c.thresholdReached) {
            return true;
        }
        return c.stats.months >= c.settings.epochMonths();
    }

    /** Полный прогон с оценкой. */
    public static Fitness.Result evaluate(City start, double[] genes, long seed, double[] weightMul) {
        City c = prepare(start, genes, seed);
        while (!finished(c, true)) {
            c.step();
        }
        return Fitness.compute(c, weightMul);
    }

    /** Прогон, который возвращает сам город в конце (для чемпиона эпохи). */
    public static City replay(City start, double[] genes, long seed) {
        City c = prepare(start, genes, seed);
        while (!finished(c, true)) {
            c.step();
        }
        return c;
    }
}
