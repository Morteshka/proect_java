package ru.citysim.evolution;

/**
 * Контекст оценки особи. Из него выводится seed особи — он зависит только от номеров
 * (запуск, эпоха, попытка, поколение, особь), поэтому результат не зависит от числа потоков.
 */
public record EvaluationContext(long runSeed, int epochIndex, int attempt, int generation, int individualIndex) {

    public EvaluationContext(long runSeed, int epochIndex, int individualIndex) {
        this(runSeed, epochIndex, 0, 0, individualIndex);
    }

    /** Seed особи: одинаков при любом числе потоков. */
    public long individualSeed() {
        long h = Random64.mix(runSeed, epochIndex);
        h = Random64.mix(h, attempt);
        h = Random64.mix(h, generation);
        return Random64.mix(h, individualIndex);
    }
}
