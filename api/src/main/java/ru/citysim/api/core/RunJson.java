package ru.citysim.api.core;

import java.util.List;
import ru.citysim.model.Epoch;
import ru.citysim.model.json.JsonWriter;
import ru.citysim.simulation.CityEvent;
import ru.citysim.simulation.Fitness;
import ru.citysim.simulation.GenomeSchema;

/** JSON-ответы API. Пишутся вручную через JsonWriter — формат не зависит от Jackson. */
public final class RunJson {

    private RunJson() { }

    public static String runList(List<RunInfo> runs) {
        JsonWriter w = new JsonWriter(4096);
        w.beginArray();
        for (RunInfo r : runs) {
            w.beginObject().field("id", r.id()).field("name", r.name()).field("status", r.status().name())
                    .field("statusTitle", r.status().title).field("epoch", r.epoch())
                    .field("epochTitle", Epoch.of(Math.max(0, Math.min(4, r.epoch()))).title())
                    .field("createdAt", r.createdAt()).field("updatedAt", r.updatedAt())
                    .field("message", r.message()).field("width", r.config().width)
                    .field("height", r.config().height).field("seed", r.config().seed)
                    .field("parentRunId", r.config().parentRunId).endObject();
        }
        w.endArray();
        return w.toString();
    }

    public static String run(RunSession s) {
        JsonWriter w = new JsonWriter(8192);
        w.beginObject().field("id", s.id).field("name", s.config.name).field("status", s.status.name())
                .field("statusTitle", s.status.title).field("message", s.message).field("createdAt", s.createdAt)
                .field("evolving", s.evolving()).field("epoch", s.epoch)
                .field("epochTitle", Epoch.of(Math.max(0, Math.min(4, s.epoch))).title())
                .field("attempt", s.attempt).field("generation", s.generation)
                .field("bestFitness", s.bestFitness);
        w.name("config");
        s.config.write(w);
        w.name("chapters").beginArray();
        for (Chapter c : s.chapters) {
            chapter(w, c);
        }
        w.endArray();
        w.name("viewer").raw(s.viewer.info());
        w.endObject();
        return w.toString();
    }

    static void chapter(JsonWriter w, Chapter c) {
        w.beginObject().field("epoch", c.epoch()).field("title", Epoch.of(c.epoch()).title())
                .field("seed", c.seed()).field("fitness", c.fitness()).field("attempts", c.attempts())
                .field("generations", c.generations()).field("startTick", c.startTick()).field("endTick", c.endTick())
                .field("startDate", CityEvent.date(c.startTick())).field("endDate", CityEvent.date(c.endTick()))
                .field("population", c.population());
        w.name("genes").array(c.genes());
        w.endObject();
    }

    public static void generation(JsonWriter w, GenerationRecord g, boolean genes) {
        w.beginObject().field("epoch", g.epoch()).field("attempt", g.attempt()).field("generation", g.generation())
                .fieldRound("best", g.best(), 4).fieldRound("average", g.average(), 4).fieldRound("worst", g.worst(), 4)
                .field("reached", g.reached()).field("failed", g.failed()).fieldRound("diversity", g.diversity(), 4)
                .field("millis", g.millis()).field("bestSeed", g.bestSeed())
                .fieldRound("bestPopulation", g.bestPopulation(), 0).fieldRound("bestHappiness", g.bestHappiness(), 3);
        if (genes) {
            w.name("bestGenes").array(g.bestGenes());
        }
        w.endObject();
    }

    public static String generations(List<GenerationRecord> list) {
        JsonWriter w = new JsonWriter(list.size() * 300 + 16);
        w.beginArray();
        for (GenerationRecord g : list) {
            generation(w, g, false);
        }
        w.endArray();
        return w.toString();
    }

    public static String genomes(List<GenomeRecord> list) {
        JsonWriter w = new JsonWriter(list.size() * 500 + 16);
        w.beginArray();
        for (GenomeRecord g : list) {
            genome(w, g);
        }
        w.endArray();
        return w.toString();
    }

    public static void genome(JsonWriter w, GenomeRecord g) {
        w.beginObject().field("id", g.id()).field("runId", g.runId()).field("epoch", g.epoch())
                .field("attempt", g.attempt()).field("generation", g.generation()).field("origin", g.origin())
                .fieldRound("fitness", g.fitness(), 4).field("createdAt", g.createdAt());
        w.name("genes").array(g.genes());
        w.endObject();
    }

    public static String genome(GenomeRecord g) {
        JsonWriter w = new JsonWriter(1024);
        genome(w, g);
        return w.toString();
    }

    public static void event(JsonWriter w, StoredEvent e) {
        w.beginObject().field("tick", e.tick()).field("epoch", e.epoch()).field("type", e.type())
                .field("text", e.text()).field("x", e.x()).field("y", e.y()).field("severity", e.severity())
                .field("source", e.source()).endObject();
    }

    public static String events(List<StoredEvent> list) {
        JsonWriter w = new JsonWriter(list.size() * 160 + 16);
        w.beginArray();
        for (StoredEvent e : list) {
            event(w, e);
        }
        w.endArray();
        return w.toString();
    }

    public static String snapshotIndex(List<int[]> index) {
        JsonWriter w = new JsonWriter(index.size() * 20 + 16);
        w.beginArray();
        for (int[] e : index) {
            w.beginObject().field("epoch", e[0]).field("tick", e[1]).field("date", CityEvent.date(e[1])).endObject();
        }
        w.endArray();
        return w.toString();
    }

    public static String metrics(List<String> rows) {
        StringBuilder b = new StringBuilder(rows.size() * 700 + 2);
        b.append('[');
        for (int k = 0; k < rows.size(); k++) {
            if (k > 0) {
                b.append(',');
            }
            b.append(rows.get(k));
        }
        b.append(']');
        return b.toString();
    }

    public static String schema() {
        JsonWriter w = new JsonWriter(8192);
        w.beginObject().field("size", GenomeSchema.SIZE);
        w.name("genes").raw(GenomeSchema.json());
        w.name("fitnessTerms").beginArray();
        for (int k = 0; k < Fitness.TERMS.length; k++) {
            w.beginObject().field("key", Fitness.TERMS[k]).field("title", Fitness.TERM_TITLES[k]).endObject();
        }
        w.endArray();
        w.endObject();
        return w.toString();
    }

    public static String genomeResult(RunManager.GenomeResult r) {
        return new JsonWriter(256).beginObject().field("mode", r.mode()).field("message", r.message())
                .field("runId", r.runId()).field("genomeId", r.genomeId()).endObject().toString();
    }

    /** Данные для сравнения двух запусков: главы, поколения и показатели истории. */
    public static String compare(RunManager m, long a, long b) {
        JsonWriter w = new JsonWriter(64 * 1024);
        w.beginObject();
        for (long id : new long[] {a, b}) {
            RunSession s = m.require(id);
            w.name(id == a ? "a" : "b").beginObject();
            w.name("run").raw(run(s));
            w.name("generations").raw(generations(s.generations));
            w.name("metrics").raw(metrics(m.store().metrics(id)));
            w.endObject();
        }
        w.endObject();
        return w.toString();
    }
}
