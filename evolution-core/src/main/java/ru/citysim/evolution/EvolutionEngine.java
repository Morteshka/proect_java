package ru.citysim.evolution;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Future;

/**
 * Генетический алгоритм по этапам (эпохам).
 *
 * <p>Этап: поколения повторяются, пока лучший город не возьмёт порог эпохи. Если за
 * {@code maxGenerations} поколений порог не взят — откат: попытка начинается заново
 * с популяции из лучших геномов неудачной попытки с усиленной мутацией.
 *
 * <p>Оценка особей параллельная; seed каждой особи зависит только от номеров (эпоха, попытка,
 * поколение, индекс), а результаты собираются по индексу — итог не зависит от числа потоков.
 */
public final class EvolutionEngine {

    private static final Comparator<Individual> BY_FITNESS =
            Comparator.comparingDouble(Individual::fitness).reversed();

    private final EvolutionConfig cfg;
    private final long runSeed;
    private final ExecutorService pool;
    private final Control control;
    private final ConcurrentLinkedQueue<Genome> injected = new ConcurrentLinkedQueue<>();

    public EvolutionEngine(EvolutionConfig cfg, long runSeed, ExecutorService pool, Control control) {
        this.cfg = cfg;
        this.runSeed = runSeed;
        this.pool = pool;
        this.control = control;
    }

    public EvolutionConfig config() {
        return cfg;
    }

    /** Добавить геном (например, отредактированный игроком) в следующее поколение. */
    public void inject(Genome genome) {
        injected.add(genome);
    }

    public StageResult runStage(int stage, List<Genome> initial, FitnessEvaluator evaluator,
                                EvolutionListener listener) {
        Random64 rng = new Random64(Random64.mix(runSeed, 1000L + stage));
        List<Genome> genomes = new ArrayList<>(initial);
        int size = cfg.populationSize();
        while (genomes.size() < size) {
            genomes.add(Genome.random(initial.get(0).size(), rng));
        }
        if (genomes.size() > size) {
            genomes = new ArrayList<>(genomes.subList(0, size));
        }
        Individual bestEver = null;
        int totalGenerations = 0;
        List<Individual> carried = new ArrayList<>();
        List<Individual> last = List.of();
        for (int attempt = 0; attempt < cfg.maxAttempts(); attempt++) {
            Individual bestOfAttempt = null;
            for (int gen = 0; gen < cfg.maxGenerations(); gen++) {
                if (!control.awaitRunning()) {
                    return finish(listener, new StageResult(stage, false, true, attempt + 1, bestEver, totalGenerations));
                }
                applyInjected(genomes);
                long t0 = System.currentTimeMillis();
                List<Individual> evaluated = evaluate(stage, attempt, gen, genomes, carried, evaluator);
                if (evaluated == null) {
                    return finish(listener, new StageResult(stage, false, true, attempt + 1, bestEver, totalGenerations));
                }
                evaluated.sort(BY_FITNESS);
                last = evaluated;
                totalGenerations++;
                Individual best = evaluated.get(0);
                if (bestOfAttempt == null || best.fitness() > bestOfAttempt.fitness()) {
                    bestOfAttempt = best;
                }
                if (bestEver == null || best.fitness() > bestEver.fitness()) {
                    bestEver = best;
                }
                Individual champion = null;
                for (Individual ind : evaluated) {
                    if (ind.reached()) {
                        champion = ind;
                        break;
                    }
                }
                listener.onGeneration(stats(stage, attempt, gen, evaluated, System.currentTimeMillis() - t0),
                        evaluated);
                boolean enough = gen + 1 >= cfg.minGenerations() || gen + 1 >= cfg.maxGenerations();
                if (champion != null && enough) {
                    return finish(listener, new StageResult(stage, true, false, attempt + 1, champion, totalGenerations));
                }
                if (gen + 1 < cfg.maxGenerations()) {
                    carried = new ArrayList<>(evaluated.subList(0, Math.min(cfg.elitism(), evaluated.size())));
                    genomes = breed(evaluated, size - carried.size(), rng, 1.0);
                }
            }
            listener.onRollback(stage, attempt, bestOfAttempt);
            // Откат: эпоха начинается заново, геномы — от лучших неудачной попытки с усиленной мутацией.
            carried = new ArrayList<>();
            genomes = rollback(last, size, attempt, rng);
        }
        return finish(listener, new StageResult(stage, false, false, cfg.maxAttempts(), bestEver, totalGenerations));
    }

    private StageResult finish(EvolutionListener listener, StageResult r) {
        listener.onStageComplete(r);
        return r;
    }

    private void applyInjected(List<Genome> genomes) {
        Genome g;
        int pos = genomes.size() - 1;
        while ((g = injected.poll()) != null && pos >= 0) {
            genomes.set(pos--, g);
        }
    }

    private List<Individual> evaluate(int stage, int attempt, int gen, List<Genome> genomes,
                                      List<Individual> carried, FitnessEvaluator evaluator) {
        List<Callable<Individual>> tasks = new ArrayList<>(genomes.size());
        for (int i = 0; i < genomes.size(); i++) {
            Genome g = genomes.get(i);
            EvaluationContext ctx = new EvaluationContext(runSeed, stage, attempt, gen, carried.size() + i);
            tasks.add(() -> {
                if (!control.awaitRunning()) {
                    return null;
                }
                Evaluation e;
                try {
                    e = evaluator.evaluate(g, ctx);
                } catch (RuntimeException ex) {
                    e = new Evaluation(-1e9, false, true);
                }
                return new Individual(g, ctx.individualSeed(), e, gen == 0 && attempt == 0 ? "start" : "child");
            });
        }
        List<Individual> result = new ArrayList<>(carried);
        try {
            List<Future<Individual>> futures = new ArrayList<>(tasks.size());
            for (Callable<Individual> t : tasks) {
                futures.add(pool.submit(t));
            }
            for (Future<Individual> f : futures) {
                Individual ind = f.get();
                if (ind == null) {
                    for (Future<Individual> other : futures) {
                        other.cancel(false);
                    }
                    return null;
                }
                result.add(ind);
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return null;
        } catch (ExecutionException e) {
            throw new IllegalStateException("Ошибка оценки особи", e.getCause());
        }
        return result;
    }

    private List<Genome> breed(List<Individual> sorted, int count, Random64 rng, double sigmaScale) {
        List<Genome> children = new ArrayList<>(count);
        while (children.size() < count) {
            Individual a = GeneticOperators.select(sorted, cfg, rng);
            Individual b = GeneticOperators.select(sorted, cfg, rng);
            double[] child = GeneticOperators.crossover(a.genome().toArray(), b.genome().toArray(), cfg, rng);
            child = GeneticOperators.mutate(child, cfg, sigmaScale, rng);
            children.add(new Genome(child));
        }
        return children;
    }

    private List<Genome> rollback(List<Individual> last, int size, int attempt, Random64 rng) {
        int keep = Math.max(2, last.size() / 4);
        List<Individual> top = new ArrayList<>(last.subList(0, Math.min(keep, last.size())));
        double scale = 1.5 + 0.5 * attempt;
        List<Genome> genomes = new ArrayList<>(size);
        for (Individual ind : top) {
            if (genomes.size() >= size) {
                break;
            }
            genomes.add(new Genome(GeneticOperators.mutate(ind.genome().toArray(), cfg, scale, rng)));
        }
        genomes.addAll(breed(top, Math.max(0, size - genomes.size() - size / 6), rng, scale));
        while (genomes.size() < size) {
            genomes.add(Genome.random(top.get(0).genome().size(), rng));
        }
        return genomes;
    }

    static GenerationStats stats(int stage, int attempt, int gen, List<Individual> sorted, long millis) {
        double sum = 0;
        int reached = 0;
        int failed = 0;
        for (Individual i : sorted) {
            sum += i.fitness();
            if (i.reached()) {
                reached++;
            }
            if (i.evaluation() != null && i.evaluation().failed()) {
                failed++;
            }
        }
        Individual best = sorted.get(0);
        double div = 0;
        for (Individual i : sorted) {
            div += i.genome().distance(best.genome());
        }
        return new GenerationStats(stage, attempt, gen, best.fitness(), sum / sorted.size(),
                sorted.get(sorted.size() - 1).fitness(), reached, failed, div / sorted.size(), best, millis);
    }
}
