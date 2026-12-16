package ru.citysim.api.core;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ThreadFactory;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.zip.GZIPOutputStream;
import ru.citysim.evolution.Evaluation;
import ru.citysim.evolution.EvolutionConfig;
import ru.citysim.evolution.EvolutionEngine;
import ru.citysim.evolution.EvolutionListener;
import ru.citysim.evolution.FitnessEvaluator;
import ru.citysim.evolution.GenerationStats;
import ru.citysim.evolution.GeneticOperators;
import ru.citysim.evolution.Genome;
import ru.citysim.evolution.Individual;
import ru.citysim.evolution.Random64;
import ru.citysim.evolution.StageResult;
import ru.citysim.model.Epoch;
import ru.citysim.model.json.JsonWriter;
import ru.citysim.simulation.City;
import ru.citysim.simulation.CityEvent;
import ru.citysim.simulation.CityState;
import ru.citysim.simulation.CityViewJson;
import ru.citysim.simulation.EpochRun;
import ru.citysim.simulation.Fitness;
import ru.citysim.simulation.GenomeSchema;

/**
 * Проводит запуск через эпохи: для каждой эпохи — эволюция популяции городов, затем запись
 * чемпиона (снапшоты, показатели, журнал, полное состояние) и переход его города в следующую эпоху.
 */
final class EvolutionDriver implements Runnable {

    static final int SNAPSHOT_EVERY = 6;

    private final RunSession s;
    private final RunManager m;
    private final RunStore store;

    EvolutionDriver(RunSession s, RunManager m) {
        this.s = s;
        this.m = m;
        this.store = m.store();
    }

    @Override
    public void run() {
        RunConfig cfg = s.config;
        EvolutionConfig ec = cfg.evolution();
        ExecutorService pool = Executors.newFixedThreadPool(ec.threads(), daemonThreads("eval-" + s.id));
        try {
            m.setStatus(s, RunStatus.RUNNING, "Эволюция идёт");
            City start = Story.rebuild(cfg, s.catalog, s.chapters);
            int first = s.chapters.size();
            if (first >= Epoch.values().length) {
                m.setStatus(s, RunStatus.LIVING, "Город живёт в современной эпохе");
                return;
            }
            EvolutionEngine engine = new EvolutionEngine(ec, cfg.seed, pool, s.control);
            s.engine = engine;
            Random64 rng = new Random64(Random64.mix(cfg.seed, 77 + first));
            List<Genome> initial;
            if (first == 0) {
                Genome founder = new Genome(GenomeSchema.normalize(cfg.founder));
                initial = GeneticOperators.seeded(founder, ec.populationSize(), ec, 1.5, 0.3, rng);
            } else {
                Genome last = new Genome(GenomeSchema.normalize(s.chapters.get(first - 1).genes()));
                initial = GeneticOperators.seeded(last, ec.populationSize(), ec, 1.0, 0.1, rng);
            }
            for (int e = first; e < Epoch.values().length; e++) {
                s.epoch = e;
                store.updateRun(s.id, RunStatus.RUNNING, e, "Эволюция: " + Epoch.of(e).title());
                final City epochStart = start;
                FitnessEvaluator evaluator = (genome, ctx) -> {
                    long t0 = System.nanoTime();
                    Fitness.Result r = EpochRun.evaluate(epochStart, genome.toArray(), ctx.individualSeed(), cfg.weights);
                    m.metrics().evaluation(System.nanoTime() - t0);
                    return new Evaluation(r.fitness(), r.reached(), r.failed(), r.metrics());
                };
                StageResult res = engine.runStage(e, initial, evaluator, new Listener(e));
                if (res.cancelled()) {
                    return;
                }
                if (!res.success()) {
                    m.evolutionEvent(s, e, "failed", "эволюция не нашла стратегию для эпохи «" + Epoch.of(e).title()
                            + "» за " + res.attempts() + " попыток", 2);
                    m.setStatus(s, RunStatus.FAILED, "Эпоха «" + Epoch.of(e).title() + "» не пройдена");
                    return;
                }
                Individual champ = res.champion();
                City city = record(epochStart, champ, e, res);
                if (Epoch.of(e).isLast()) {
                    m.evolutionEvent(s, e, "living", "эволюция завершена: город живёт в современной эпохе", 2);
                    m.setStatus(s, RunStatus.LIVING, "Город живёт в современной эпохе");
                    return;
                }
                Story.close(city);
                start = city;
                initial = GeneticOperators.seeded(champ.genome(), ec.populationSize(), ec, 1.0, 0.1, rng);
            }
        } catch (RuntimeException ex) {
            m.setStatus(s, RunStatus.FAILED, "Ошибка: " + ex.getMessage());
            throw ex;
        } finally {
            pool.shutdownNow();
            s.engine = null;
        }
    }

    /** Проигрывает чемпиона эпохи, записывая историю, и возвращает его город в конце эпохи. */
    private City record(City epochStart, Individual champ, int epoch, StageResult res) {
        City city = EpochRun.prepare(epochStart, champ.genome().toArray(), champ.seed());
        int startTick = city.tick();
        List<int[]> ticks = new ArrayList<>();
        List<String> metrics = new ArrayList<>();
        store.saveSnapshot(s.id, epoch, city.tick(), gzip(CityViewJson.snapshot(city, "replay")));
        while (!EpochRun.finished(city, true)) {
            city.step();
            ticks.add(new int[] {epoch, city.tick()});
            metrics.add(city.lastSample().toJson());
            if ((city.tick() - startTick) % SNAPSHOT_EVERY == 0) {
                store.saveSnapshot(s.id, epoch, city.tick(), gzip(CityViewJson.snapshot(city, "replay")));
            }
        }
        store.saveSnapshot(s.id, epoch, city.tick(), gzip(CityViewJson.snapshot(city, "replay")));
        store.saveMetrics(s.id, ticks, metrics);
        List<StoredEvent> events = new ArrayList<>();
        // Журнал копируется вместе с городом; берём только события этой эпохи
        // (порог прошлой эпохи записан в тот же месяц, что и вход в новую, — его пропускаем).
        for (CityEvent ev : city.log()) {
            if (ev.tick() > startTick || (ev.tick() == startTick && !"threshold".equals(ev.type()))) {
                events.add(new StoredEvent(ev.tick(), epoch, ev.type(), ev.text(), ev.x(), ev.y(), ev.severity(), "city"));
            }
        }
        store.saveEvents(s.id, events);
        store.saveState(s.id, epoch, city.tick(), CityState.save(city));
        Chapter ch = new Chapter(epoch, champ.genome().toArray(), champ.seed(), champ.fitness(), res.attempts(),
                res.generations(), startTick, city.tick(), city.population());
        s.chapters.add(ch);
        store.saveChapter(s.id, ch);
        store.saveGenome(new GenomeRecord(0, s.id, epoch, res.attempts() - 1, -1, "champion",
                champ.genome().toArray(), champ.fitness(), System.currentTimeMillis()));
        String title = Epoch.of(epoch).title();
        m.evolutionEvent(s, epoch, "advance", "эпоха «" + title + "» пройдена: чемпион взял порог за "
                + years((city.tick() - startTick) / 12) + ", попыток: " + res.attempts(), 2);
        JsonWriter w = new JsonWriter(512);
        w.beginObject().field("type", "epoch").field("kind", "advance").field("epoch", epoch)
                .field("title", title).field("attempts", res.attempts()).field("generations", res.generations())
                .field("fitness", champ.fitness()).field("chapters", s.chapters.size()).endObject();
        m.broadcast(s.id, w.toString());
        s.viewer.announce();
        return city;
    }

    private final class Listener implements EvolutionListener {
        private final int epoch;

        Listener(int epoch) {
            this.epoch = epoch;
        }

        @Override
        public void onGeneration(GenerationStats st, List<Individual> population) {
            Individual best = st.bestIndividual();
            double pop = best.evaluation().metrics().getOrDefault("population", 0.0);
            double hap = best.evaluation().metrics().getOrDefault("happiness", 0.0);
            GenerationRecord g = new GenerationRecord(epoch, st.attempt(), st.generation(), st.best(), st.average(),
                    st.worst(), st.reached(), st.failed(), st.diversity(), st.millis(), best.genome().toArray(),
                    best.seed(), pop, hap);
            s.generations.add(g);
            s.attempt = st.attempt();
            s.generation = st.generation();
            s.bestFitness = st.best();
            store.saveGeneration(s.id, g);
            store.saveGenome(new GenomeRecord(0, s.id, epoch, st.attempt(), st.generation(), "best",
                    best.genome().toArray(), best.fitness(), System.currentTimeMillis()));
            m.metrics().generationDuration(st.millis(), population.size());
            JsonWriter w = new JsonWriter(512);
            w.beginObject().field("type", "generation");
            w.name("record");
            RunJson.generation(w, g, false);
            w.endObject();
            m.broadcast(s.id, w.toString());
        }

        @Override
        public void onRollback(int stage, int attempt, Individual bestOfAttempt) {
            m.evolutionEvent(s, stage, "rollback", "откат эпохи «" + Epoch.of(stage).title()
                    + "»: ни один город не взял порог, попытка " + (attempt + 2) + " с мутированными геномами", 2);
            JsonWriter w = new JsonWriter(256);
            w.beginObject().field("type", "epoch").field("kind", "rollback").field("epoch", stage)
                    .field("attempt", attempt + 1).endObject();
            m.broadcast(s.id, w.toString());
        }
    }

    /** «1 год», «3 года», «7 лет». */
    static String years(int n) {
        int a = Math.abs(n) % 100;
        int b = a % 10;
        String word = (a >= 11 && a <= 14) ? "лет" : b == 1 ? "год" : (b >= 2 && b <= 4) ? "года" : "лет";
        return n + " " + word;
    }

    static byte[] gzip(String json) {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream(json.length() / 4 + 64);
        try (GZIPOutputStream out = new GZIPOutputStream(bytes)) {
            out.write(json.getBytes(StandardCharsets.UTF_8));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        return bytes.toByteArray();
    }

    static ThreadFactory daemonThreads(String prefix) {
        AtomicInteger n = new AtomicInteger();
        return r -> {
            Thread t = new Thread(r, prefix + "-" + n.incrementAndGet());
            t.setDaemon(true);
            // Расчёт поколений не должен отнимать процессор у живого города и веб-сервера
            if (prefix.startsWith("eval")) {
                t.setPriority(Thread.MIN_PRIORITY);
            }
            return t;
        };
    }
}
