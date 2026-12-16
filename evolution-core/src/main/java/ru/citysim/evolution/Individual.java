package ru.citysim.evolution;

/**
 * Особь: геном, seed, с которым её город прожил эпоху, и оценка.
 * По (геному, seed) город воспроизводится точно — так показываются чемпионы.
 */
public record Individual(Genome genome, long seed, Evaluation evaluation, String origin) {

    public double fitness() {
        return evaluation == null ? Double.NEGATIVE_INFINITY : evaluation.fitness();
    }

    public boolean reached() {
        return evaluation != null && evaluation.thresholdReached();
    }
}
