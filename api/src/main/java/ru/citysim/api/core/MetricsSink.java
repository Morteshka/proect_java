package ru.citysim.api.core;

/** Метрики производительности (Micrometer-адаптер в Spring-слое). */
public interface MetricsSink {
    MetricsSink NONE = new MetricsSink() { };

    default void tickDuration(long nanos) { }

    default void generationDuration(long millis, int individuals) { }

    default void evaluation(long nanos) { }
}
