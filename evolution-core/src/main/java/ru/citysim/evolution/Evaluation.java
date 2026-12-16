package ru.citysim.evolution;

import java.util.Map;

/**
 * Результат оценки города.
 *
 * @param fitness          взвешенная приспособленность
 * @param thresholdReached достигнут ли порог эпохи (знания и благополучие)
 * @param failed           провал: вымирание или банкротство
 * @param metrics          показатели для истории и графиков (население, довольство…)
 */
public record Evaluation(double fitness, boolean thresholdReached, boolean failed, Map<String, Double> metrics) {

    public Evaluation(double fitness, boolean thresholdReached, boolean failed) {
        this(fitness, thresholdReached, failed, Map.of());
    }
}
