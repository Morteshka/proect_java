package ru.citysim.evolution;

import java.util.ArrayList;
import java.util.List;

/** Селекция (турнирная, рулетка), скрещивание (одноточечное, равномерное), мутация (точечная, блочная). */
public final class GeneticOperators {

    private GeneticOperators() { }

    /** Выбирает родителя из популяции, отсортированной по убыванию приспособленности. */
    public static Individual select(List<Individual> pop, EvolutionConfig cfg, Random64 rng) {
        if (cfg.selection() == Selection.ROULETTE) {
            return roulette(pop, rng);
        }
        Individual best = null;
        for (int k = 0; k < cfg.tournamentSize(); k++) {
            Individual c = pop.get(rng.nextInt(pop.size()));
            if (best == null || c.fitness() > best.fitness()) {
                best = c;
            }
        }
        return best;
    }

    /** Рулетка по приспособленности, сдвинутой так, чтобы худшая особь имела небольшой, но ненулевой шанс. */
    static Individual roulette(List<Individual> pop, Random64 rng) {
        double min = Double.POSITIVE_INFINITY;
        double max = Double.NEGATIVE_INFINITY;
        for (Individual i : pop) {
            min = Math.min(min, i.fitness());
            max = Math.max(max, i.fitness());
        }
        double offset = (max - min) * 0.05 + 1e-9;
        double total = 0;
        for (Individual i : pop) {
            total += i.fitness() - min + offset;
        }
        double r = rng.nextDouble() * total;
        for (Individual i : pop) {
            r -= i.fitness() - min + offset;
            if (r <= 0) {
                return i;
            }
        }
        return pop.get(pop.size() - 1);
    }

    public static double[] crossover(double[] a, double[] b, EvolutionConfig cfg, Random64 rng) {
        double[] child = a.clone();
        if (!rng.chance(cfg.crossoverRate())) {
            return child;
        }
        if (cfg.crossover() == CrossoverType.ONE_POINT) {
            int point = 1 + rng.nextInt(Math.max(1, a.length - 1));
            for (int i = point; i < a.length; i++) {
                child[i] = b[i];
            }
        } else {
            for (int i = 0; i < a.length; i++) {
                if (rng.chance(0.5)) {
                    child[i] = b[i];
                }
            }
        }
        return child;
    }

    /**
     * Точечная мутация: каждый ген с вероятностью mutationRate получает гауссов шум σ.
     * Блочная: с вероятностью blockMutationRate группа из 2–5 соседних генов сдвигается вместе.
     */
    public static double[] mutate(double[] genes, EvolutionConfig cfg, double sigmaScale, Random64 rng) {
        double[] g = genes.clone();
        double sigma = cfg.mutationSigma() * sigmaScale;
        for (int i = 0; i < g.length; i++) {
            if (rng.chance(cfg.mutationRate())) {
                g[i] = clamp(g[i] + rng.gaussian() * sigma);
            }
        }
        if (rng.chance(cfg.blockMutationRate()) && g.length > 1) {
            int len = 2 + rng.nextInt(4);
            int start = rng.nextInt(g.length);
            double shift = rng.gaussian() * sigma * 1.5;
            for (int i = start; i < Math.min(g.length, start + len); i++) {
                g[i] = clamp(g[i] + shift);
            }
        }
        return g;
    }

    static double clamp(double v) {
        return Math.max(0, Math.min(1, v));
    }

    /** Популяция вокруг основателя: сам основатель и его мутанты. */
    public static List<Genome> seeded(Genome founder, int size, EvolutionConfig cfg, double sigmaScale,
                                      double randomShare, Random64 rng) {
        List<Genome> list = new ArrayList<>(size);
        list.add(founder);
        int randoms = (int) Math.round(size * randomShare);
        while (list.size() < size - randoms) {
            double[] g = founder.toArray();
            // Каждый мутант гарантированно меняется: несколько проходов мутации.
            for (int pass = 0; pass < 3; pass++) {
                g = mutate(g, cfg, sigmaScale, rng);
            }
            list.add(new Genome(g));
        }
        while (list.size() < size) {
            list.add(Genome.random(founder.size(), rng));
        }
        return list;
    }
}
