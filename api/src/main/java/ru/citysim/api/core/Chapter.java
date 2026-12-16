package ru.citysim.api.core;

/**
 * Глава истории города: эпоха, пройденная чемпионом. По (геному, seed) глава воспроизводится точно.
 *
 * @param epoch       номер эпохи
 * @param genes       геном чемпиона
 * @param seed        seed, с которым чемпион прожил эпоху
 * @param fitness     приспособленность чемпиона
 * @param attempts    попыток (откатов + 1)
 * @param generations поколений эволюции в эпохе
 * @param startTick   месяц начала эпохи
 * @param endTick     месяц, когда порог удержан (переход)
 * @param population  население в конце эпохи
 */
public record Chapter(int epoch, double[] genes, long seed, double fitness, int attempts, int generations,
                      int startTick, int endTick, int population) { }
