package ru.citysim.api.core;

import java.util.HashMap;
import java.util.Map;
import ru.citysim.model.catalog.Catalog;

/**
 * Эксперимент без UI и без Spring: эволюция через все эпохи с выводом в консоль.
 * Пример: {@code java -cp api.jar ru.citysim.api.core.ExperimentCli --size=64 --seed=42 --population=24}
 * (в Docker-образе удобнее профиль headless — он ещё и пишет результат в базу).
 */
public final class ExperimentCli {

    private ExperimentCli() { }

    public static void main(String[] args) throws InterruptedException {
        Map<String, String> a = parse(args);
        RunConfig cfg = configFrom(a);
        RunManager m = new RunManager(Catalog.defaults(), new InMemoryRunStore());
        run(m, cfg, true);
    }

    public static Map<String, String> parse(String[] args) {
        Map<String, String> a = new HashMap<>();
        for (String s : args) {
            if (s.startsWith("--") && s.contains("=")) {
                a.put(s.substring(2, s.indexOf('=')), s.substring(s.indexOf('=') + 1));
            }
        }
        return a;
    }

    public static RunConfig configFrom(Map<String, String> a) {
        RunConfig cfg = new RunConfig();
        cfg.name = a.getOrDefault("name", "Эксперимент");
        int size = Integer.parseInt(a.getOrDefault("size", "64"));
        cfg.width = Integer.parseInt(a.getOrDefault("width", String.valueOf(size)));
        cfg.height = Integer.parseInt(a.getOrDefault("height", String.valueOf(size)));
        cfg.seed = Long.parseLong(a.getOrDefault("seed", "42"));
        cfg.populationSize = Integer.parseInt(a.getOrDefault("population", "24"));
        cfg.minGenerations = Integer.parseInt(a.getOrDefault("minGenerations", "4"));
        cfg.maxGenerations = Integer.parseInt(a.getOrDefault("generations", "10"));
        cfg.threads = Integer.parseInt(a.getOrDefault("threads", String.valueOf(cfg.threads)));
        cfg.epochMonths = Integer.parseInt(a.getOrDefault("epochMonths", "300"));
        return cfg.validated();
    }

    /** Запускает эволюцию и ждёт конца, печатая поколения и эпохи. */
    public static RunSession run(RunManager m, RunConfig cfg, boolean print) throws InterruptedException {
        if (print) {
            m.setBroadcaster((id, json) -> {
                if (json.startsWith("{\"type\":\"generation\"") || json.startsWith("{\"type\":\"epoch\"")
                        || json.startsWith("{\"type\":\"status\"") || json.startsWith("{\"type\":\"log\"")) {
                    System.out.println(json);
                }
            });
        }
        RunSession s = m.create(cfg);
        long t0 = System.currentTimeMillis();
        m.start(s.id());
        s.viewer().setPaused(true);
        while (s.evolving() || s.status() == RunStatus.CREATED) {
            Thread.sleep(200);
        }
        if (print) {
            System.out.printf("Готово за %.1f с: %s, эпох пройдено %d%n", (System.currentTimeMillis() - t0) / 1000.0,
                    s.status().title, s.chapters().size());
        }
        return s;
    }
}
