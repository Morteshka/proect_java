package ru.citysim.evolution;

/**
 * Параметры эволюции.
 *
 * @param populationSize    размер популяции (50–200 по ТЗ; меньше — для быстрых экспериментов)
 * @param minGenerations    минимум поколений в эпохе: даже если порог взят сразу, эволюция успевает улучшить стратегию
 * @param maxGenerations    максимум поколений в одной попытке эпохи (не взят порог — откат)
 * @param maxAttempts       попыток (откатов) эпохи до остановки
 * @param crossoverRate     вероятность скрещивания
 * @param mutationRate      вероятность точечной мутации гена
 * @param mutationSigma     сила точечной мутации (σ гауссова шума)
 * @param blockMutationRate вероятность блочной мутации (сдвиг группы соседних генов)
 * @param elitism           сколько лучших переходит в следующее поколение без изменений
 * @param selection         способ отбора
 * @param tournamentSize    размер турнира
 * @param crossover         способ скрещивания
 * @param threads           потоков для параллельной оценки
 */
public record EvolutionConfig(int populationSize, int minGenerations, int maxGenerations, int maxAttempts, double crossoverRate,
                              double mutationRate, double mutationSigma, double blockMutationRate, int elitism,
                              Selection selection, int tournamentSize, CrossoverType crossover, int threads) {

    public EvolutionConfig {
        populationSize = Math.max(4, Math.min(500, populationSize));
        maxGenerations = Math.max(1, maxGenerations);
        minGenerations = Math.max(1, Math.min(maxGenerations, minGenerations));
        maxAttempts = Math.max(1, maxAttempts);
        crossoverRate = clamp(crossoverRate);
        mutationRate = clamp(mutationRate);
        mutationSigma = Math.max(0.001, Math.min(1, mutationSigma));
        blockMutationRate = clamp(blockMutationRate);
        elitism = Math.max(0, Math.min(populationSize - 1, elitism));
        tournamentSize = Math.max(2, Math.min(populationSize, tournamentSize));
        threads = Math.max(1, Math.min(64, threads));
        if (selection == null) {
            selection = Selection.TOURNAMENT;
        }
        if (crossover == null) {
            crossover = CrossoverType.UNIFORM;
        }
    }

    private static double clamp(double v) {
        return Double.isNaN(v) ? 0 : Math.max(0, Math.min(1, v));
    }

    public static EvolutionConfig defaults() {
        return new EvolutionConfig(24, 4, 10, 10, 0.8, 0.12, 0.12, 0.08, 2, Selection.TOURNAMENT, 3,
                CrossoverType.UNIFORM, Math.max(1, Runtime.getRuntime().availableProcessors() / 2));
    }
}
