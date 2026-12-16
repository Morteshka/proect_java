package ru.citysim.evolution;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.Test;

class EvolutionTest {

    /** Приспособленность — среднее значение генов; порог «взят», если среднее выше заданного. */
    private static FitnessEvaluator meanAbove(double threshold) {
        return (g, ctx) -> {
            double s = 0;
            for (double v : g.toArray()) {
                s += v;
            }
            double mean = s / g.size();
            return new Evaluation(mean + new Random64(ctx.individualSeed()).nextDouble() * 1e-6, mean > threshold, false);
        };
    }

    private static EvolutionConfig cfg(int threads, int maxGens, int attempts) {
        return new EvolutionConfig(20, 3, maxGens, attempts, 0.8, 0.2, 0.15, 0.1, 2, Selection.TOURNAMENT, 3,
                CrossoverType.UNIFORM, threads);
    }

    private static List<Genome> start(long seed) {
        Random64 rng = new Random64(seed);
        List<Genome> list = new ArrayList<>();
        for (int i = 0; i < 20; i++) {
            list.add(Genome.random(10, rng));
        }
        return list;
    }

    @Test
    void seedDoesNotDependOnThreads() {
        assertEquals(new EvaluationContext(42, 1, 0, 3, 7).individualSeed(), new EvaluationContext(42, 1, 0, 3, 7).individualSeed());
        assertNotEquals(new EvaluationContext(42, 1, 0, 3, 7).individualSeed(), new EvaluationContext(42, 1, 0, 3, 8).individualSeed());
        assertNotEquals(new EvaluationContext(42, 1, 0, 3, 7).individualSeed(), new EvaluationContext(42, 1, 1, 3, 7).individualSeed());
    }

    @Test
    void operatorsKeepGenesInRange() {
        Random64 rng = new Random64(1);
        EvolutionConfig c = new EvolutionConfig(10, 1, 5, 1, 1, 1, 1, 1, 1, Selection.ROULETTE, 3, CrossoverType.ONE_POINT, 1);
        for (int k = 0; k < 200; k++) {
            double[] a = Genome.random(12, rng).toArray();
            double[] b = Genome.random(12, rng).toArray();
            double[] child = GeneticOperators.mutate(GeneticOperators.crossover(a, b, c, rng), c, 3, rng);
            for (double v : child) {
                assertTrue(v >= 0 && v <= 1);
            }
        }
    }

    @Test
    void evolutionImprovesAndReachesThreshold() {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            EvolutionEngine e = new EvolutionEngine(cfg(2, 40, 3), 5, pool, new Control());
            List<Double> best = new ArrayList<>();
            StageResult r = e.runStage(0, start(5), meanAbove(0.7), new EvolutionListener() {
                @Override
                public void onGeneration(GenerationStats s, List<Individual> p) {
                    best.add(s.best());
                }
            });
            assertTrue(r.success(), "эволюция поднимает среднее генов выше 0.7");
            assertTrue(best.get(best.size() - 1) > best.get(0));
            assertTrue(r.champion().reached());
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void resultDoesNotDependOnThreadCount() {
        double[] one = runWith(1);
        double[] four = runWith(4);
        assertEquals(one.length, four.length);
        for (int i = 0; i < one.length; i++) {
            assertEquals(one[i], four[i], 0.0);
        }
    }

    private static double[] runWith(int threads) {
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        try {
            EvolutionEngine e = new EvolutionEngine(cfg(threads, 6, 1), 77, pool, new Control());
            return e.runStage(0, start(77), meanAbove(2.0), new EvolutionListener() { }).champion().genome().toArray();
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void unreachableThresholdRollsBack() {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            int[] rollbacks = {0};
            EvolutionEngine e = new EvolutionEngine(cfg(2, 3, 3), 9, pool, new Control());
            StageResult r = e.runStage(0, start(9), meanAbove(2.0), new EvolutionListener() {
                @Override
                public void onRollback(int stage, int attempt, Individual best) {
                    rollbacks[0]++;
                }
            });
            assertFalse(r.success());
            assertEquals(3, rollbacks[0], "каждая неудачная попытка откатывает эпоху");
            assertEquals(9, r.generations());
        } finally {
            pool.shutdownNow();
        }
    }
}
