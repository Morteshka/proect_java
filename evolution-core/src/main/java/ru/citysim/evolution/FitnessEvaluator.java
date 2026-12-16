package ru.citysim.evolution;

/**
 * Единственная точка связи эволюции с внешним миром.
 * Эволюция не знает, что внутри город: реализацию (запуск симуляции) даёт модуль api.
 */
@FunctionalInterface
public interface FitnessEvaluator {

    /**
     * Оценивает геном. Должен быть детерминированным для одного контекста
     * и потокобезопасным: популяция оценивается параллельно.
     */
    Evaluation evaluate(Genome genome, EvaluationContext context);
}
