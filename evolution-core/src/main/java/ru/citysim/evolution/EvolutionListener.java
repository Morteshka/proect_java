package ru.citysim.evolution;

import java.util.List;

/** Уведомления о ходе эволюции (для API, журнала и метрик). Методы вызываются из потока эволюции. */
public interface EvolutionListener {

    default void onGeneration(GenerationStats stats, List<Individual> population) { }

    /** Эпоха провалилась: ни один город не взял порог за отведённые поколения — откат к началу. */
    default void onRollback(int stage, int attempt, Individual bestOfAttempt) { }

    default void onStageComplete(StageResult result) { }
}
