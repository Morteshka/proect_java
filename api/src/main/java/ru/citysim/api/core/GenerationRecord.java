package ru.citysim.api.core;

/** Строка истории поколений для графика приспособленности. */
public record GenerationRecord(int epoch, int attempt, int generation, double best, double average, double worst,
                               int reached, int failed, double diversity, long millis, double[] bestGenes,
                               long bestSeed, double bestPopulation, double bestHappiness) { }
