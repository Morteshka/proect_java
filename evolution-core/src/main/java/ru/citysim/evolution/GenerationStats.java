package ru.citysim.evolution;

/**
 * Итог поколения.
 *
 * @param stage     номер этапа (эпохи)
 * @param attempt   номер попытки эпохи (0 — первая, дальше — после откатов)
 * @param generation номер поколения в попытке
 * @param best      лучшая приспособленность
 * @param average   средняя приспособленность
 * @param worst     худшая приспособленность
 * @param reached   сколько особей достигли порога эпохи
 * @param failed    сколько городов вымерло или обанкротилось
 * @param diversity среднее расстояние геномов до лучшего (0..~0.5)
 * @param bestIndividual лучшая особь поколения
 * @param millis    время оценки поколения
 */
public record GenerationStats(int stage, int attempt, int generation, double best, double average, double worst,
                              int reached, int failed, double diversity, Individual bestIndividual, long millis) { }
