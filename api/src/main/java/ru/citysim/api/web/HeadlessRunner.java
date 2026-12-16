package ru.citysim.api.web;

import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.context.ApplicationContext;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import ru.citysim.api.core.ExperimentCli;
import ru.citysim.api.core.RunConfig;
import ru.citysim.api.core.RunManager;
import ru.citysim.api.core.RunSession;

/**
 * Headless-режим (профиль headless): эволюция без UI и веб-сервера, результат сохраняется в базу.
 * Пример: {@code java -jar city-evolution.jar --spring.profiles.active=headless --size=80 --seed=7}
 */
@Component
@Profile("headless")
public class HeadlessRunner implements CommandLineRunner {

    private static final Logger LOG = LoggerFactory.getLogger(HeadlessRunner.class);

    private final RunManager manager;
    private final ApplicationContext context;

    public HeadlessRunner(RunManager manager, ApplicationContext context) {
        this.manager = manager;
        this.context = context;
    }

    @Override
    public void run(String... args) throws Exception {
        Map<String, String> a = ExperimentCli.parse(args);
        RunConfig cfg = ExperimentCli.configFrom(a);
        LOG.info("Headless-эксперимент: карта {}×{}, seed {}, популяция {}", cfg.width, cfg.height, cfg.seed,
                cfg.populationSize);
        RunSession s = ExperimentCli.run(manager, cfg, true);
        LOG.info("Запуск {} завершён: {} (эпох: {})", s.id(), s.status().title, s.chapters().size());
        int code = s.chapters().size() == 5 ? 0 : 1;
        System.exit(SpringApplication.exit(context, () -> code));
    }
}
