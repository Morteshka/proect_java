package ru.citysim.evolution;

/**
 * Итог этапа (эпохи).
 *
 * @param stage     номер этапа
 * @param success   порог взят
 * @param cancelled эволюцию остановили
 * @param attempts  сколько попыток понадобилось
 * @param champion  лучшая особь: при успехе — та, что взяла порог
 * @param generations всего оценено поколений
 */
public record StageResult(int stage, boolean success, boolean cancelled, int attempts, Individual champion,
                          int generations) { }
