package ru.citysim.api.core;

/**
 * Сохранённый геном: лучший в поколении, чемпион эпохи или правка игрока.
 *
 * @param origin best | champion | edited
 */
public record GenomeRecord(long id, long runId, int epoch, int attempt, int generation, String origin,
                           double[] genes, double fitness, long createdAt) { }
