package ru.citysim.evolution;

import java.util.Arrays;

/**
 * Геном города: вектор вещественных генов в диапазоне [0, 1].
 * Смысл генов задаёт схема генома в simulation-engine (GenomeSchema) — эволюция о нём не знает.
 */
public final class Genome {
    private final double[] genes;

    public Genome(double[] genes) {
        this.genes = genes.clone();
        for (int i = 0; i < this.genes.length; i++) {
            this.genes[i] = clamp(this.genes[i]);
        }
    }

    private static double clamp(double v) {
        return Double.isNaN(v) ? 0.5 : Math.max(0.0, Math.min(1.0, v));
    }

    public static Genome random(int size, Random64 rng) {
        double[] g = new double[size];
        for (int i = 0; i < size; i++) {
            g[i] = rng.nextDouble();
        }
        return new Genome(g);
    }

    public int size() {
        return genes.length;
    }

    public double get(int i) {
        return genes[i];
    }

    public double[] toArray() {
        return genes.clone();
    }

    public Genome with(int i, double value) {
        double[] copy = genes.clone();
        copy[i] = clamp(value);
        return new Genome(copy);
    }

    /** Евклидово расстояние, нормированное на длину — для оценки разнообразия популяции. */
    public double distance(Genome o) {
        double s = 0;
        for (int i = 0; i < Math.min(genes.length, o.genes.length); i++) {
            double d = genes[i] - o.genes[i];
            s += d * d;
        }
        return Math.sqrt(s / Math.max(1, genes.length));
    }

    @Override
    public boolean equals(Object o) {
        return o instanceof Genome g && Arrays.equals(genes, g.genes);
    }

    @Override
    public int hashCode() {
        return Arrays.hashCode(genes);
    }

    @Override
    public String toString() {
        return Arrays.toString(genes);
    }
}
