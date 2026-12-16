package ru.citysim.api.config;

import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import java.util.concurrent.TimeUnit;
import ru.citysim.api.core.MetricsSink;
import ru.citysim.api.core.RunInfo;
import ru.citysim.api.core.RunManager;

/** Метрики производительности для Actuator: время тика, поколения, оценки особи, число активных запусков. */
public final class MicrometerMetrics implements MetricsSink {

    private final Timer tick;
    private final Timer generation;
    private final Timer evaluation;
    private final Counter individuals;

    public MicrometerMetrics(MeterRegistry registry, RunManager manager) {
        tick = Timer.builder("citysim.tick").description("Время одного тика (месяца) живого города")
                .publishPercentiles(0.5, 0.95, 0.99).register(registry);
        generation = Timer.builder("citysim.generation").description("Время оценки поколения").register(registry);
        evaluation = Timer.builder("citysim.evaluation").description("Время прогона одной особи через эпоху")
                .register(registry);
        individuals = Counter.builder("citysim.individuals").description("Оценено особей").register(registry);
        Gauge.builder("citysim.runs.active", manager, m -> m.list().stream().filter(RunInfo::active).count())
                .description("Активные запуски").register(registry);
    }

    @Override
    public void tickDuration(long nanos) {
        tick.record(nanos, TimeUnit.NANOSECONDS);
    }

    @Override
    public void generationDuration(long millis, int count) {
        generation.record(millis, TimeUnit.MILLISECONDS);
        individuals.increment(count);
    }

    @Override
    public void evaluation(long nanos) {
        evaluation.record(nanos, TimeUnit.NANOSECONDS);
    }
}
