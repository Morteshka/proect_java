package ru.citysim.api.core;

import java.util.Map;
import ru.citysim.evolution.CrossoverType;
import ru.citysim.evolution.EvolutionConfig;
import ru.citysim.evolution.Selection;
import ru.citysim.model.json.Json;
import ru.citysim.model.json.JsonWriter;
import ru.citysim.model.world.CityMap;
import ru.citysim.simulation.Fitness;
import ru.citysim.simulation.GenomeSchema;
import ru.citysim.simulation.SimSettings;

/**
 * Параметры запуска, которые пользователь задаёт перед стартом: размер карты, seed,
 * параметры эволюции и симуляции, множители весов фитнеса, необязательный геном-основатель.
 */
public final class RunConfig {
    public String name = "Новый мир";
    public int width = 64;
    public int height = 64;
    public long seed = 42;
    public int populationSize = 24;
    public int minGenerations = 4;
    public int maxGenerations = 10;
    public int maxAttempts = 10;
    public double crossoverRate = 0.8;
    public double mutationRate = 0.12;
    public double mutationSigma = 0.12;
    public double blockMutationRate = 0.08;
    public int elitism = 2;
    public Selection selection = Selection.TOURNAMENT;
    public int tournamentSize = 3;
    public CrossoverType crossover = CrossoverType.UNIFORM;
    public int threads = Math.max(1, Runtime.getRuntime().availableProcessors() / 2);
    public int epochMonths = 300;
    public int maxAgents = SimSettings.MAX_AGENTS_LIMIT;
    public int upgradeWindow = 48;
    /** Множители весов фитнеса P, S, E, G, T, C (умножают веса эпохи). */
    public double[] weights = {1, 1, 1, 1, 1, 1};
    /** Геном-основатель (null — стандартный + случайные особи). */
    public double[] founder;
    /** Из какого запуска создан (для форков), или 0. */
    public long parentRunId;

    public RunConfig validated() {
        width = clampInt(width, CityMap.MIN_SIZE, CityMap.MAX_SIZE);
        height = clampInt(height, CityMap.MIN_SIZE, CityMap.MAX_SIZE);
        populationSize = clampInt(populationSize, 4, 200);
        maxGenerations = clampInt(maxGenerations, 1, 500);
        minGenerations = clampInt(minGenerations, 1, maxGenerations);
        maxAttempts = clampInt(maxAttempts, 1, 100);
        elitism = clampInt(elitism, 0, populationSize - 1);
        tournamentSize = clampInt(tournamentSize, 2, populationSize);
        threads = clampInt(threads, 1, 64);
        epochMonths = clampInt(epochMonths, 60, 1200);
        maxAgents = clampInt(maxAgents, 100, SimSettings.MAX_AGENTS_LIMIT);
        upgradeWindow = clampInt(upgradeWindow, 6, 240);
        if (weights == null || weights.length != Fitness.TERMS.length) {
            weights = new double[] {1, 1, 1, 1, 1, 1};
        }
        for (int k = 0; k < weights.length; k++) {
            weights[k] = Math.max(0, Math.min(5, Double.isNaN(weights[k]) ? 1 : weights[k]));
        }
        if (founder != null) {
            founder = GenomeSchema.normalize(founder);
        }
        if (name == null || name.isBlank()) {
            name = "Мир " + seed;
        }
        name = name.length() > 80 ? name.substring(0, 80) : name;
        return this;
    }

    private static int clampInt(int v, int lo, int hi) {
        return Math.max(lo, Math.min(hi, v));
    }

    public EvolutionConfig evolution() {
        return new EvolutionConfig(populationSize, minGenerations, maxGenerations, maxAttempts, crossoverRate,
                mutationRate, mutationSigma, blockMutationRate, elitism, selection, tournamentSize, crossover, threads);
    }

    public SimSettings simulation() {
        return new SimSettings(maxAgents, upgradeWindow, epochMonths);
    }

    public static RunConfig fromJson(String json) {
        RunConfig c = new RunConfig();
        if (json == null || json.isBlank()) {
            return c.validated();
        }
        Map<String, Object> m = Json.obj(Json.parse(json));
        c.name = Json.str(m, "name", c.name);
        c.width = Json.integer(m, "width", c.width);
        c.height = Json.integer(m, "height", c.height);
        c.seed = Json.lng(m, "seed", c.seed);
        c.populationSize = Json.integer(m, "populationSize", c.populationSize);
        c.minGenerations = Json.integer(m, "minGenerations", c.minGenerations);
        c.maxGenerations = Json.integer(m, "maxGenerations", c.maxGenerations);
        c.maxAttempts = Json.integer(m, "maxAttempts", c.maxAttempts);
        c.crossoverRate = Json.num(m, "crossoverRate", c.crossoverRate);
        c.mutationRate = Json.num(m, "mutationRate", c.mutationRate);
        c.mutationSigma = Json.num(m, "mutationSigma", c.mutationSigma);
        c.blockMutationRate = Json.num(m, "blockMutationRate", c.blockMutationRate);
        c.elitism = Json.integer(m, "elitism", c.elitism);
        c.selection = parseEnum(Selection.class, Json.str(m, "selection", null), c.selection);
        c.tournamentSize = Json.integer(m, "tournamentSize", c.tournamentSize);
        c.crossover = parseEnum(CrossoverType.class, Json.str(m, "crossover", null), c.crossover);
        c.threads = Json.integer(m, "threads", c.threads);
        c.epochMonths = Json.integer(m, "epochMonths", c.epochMonths);
        c.maxAgents = Json.integer(m, "maxAgents", c.maxAgents);
        c.upgradeWindow = Json.integer(m, "upgradeWindow", c.upgradeWindow);
        if (m.get("weights") instanceof java.util.List) {
            c.weights = Json.doubles(m.get("weights"));
        }
        if (m.get("founder") instanceof java.util.List) {
            c.founder = Json.doubles(m.get("founder"));
        }
        c.parentRunId = Json.lng(m, "parentRunId", 0);
        return c.validated();
    }

    private static <E extends Enum<E>> E parseEnum(Class<E> type, String v, E def) {
        if (v == null) {
            return def;
        }
        try {
            return Enum.valueOf(type, v.toUpperCase());
        } catch (IllegalArgumentException e) {
            return def;
        }
    }

    public void write(JsonWriter w) {
        w.beginObject().field("name", name).field("width", width).field("height", height).field("seed", seed)
                .field("populationSize", populationSize).field("minGenerations", minGenerations)
                .field("maxGenerations", maxGenerations).field("maxAttempts", maxAttempts)
                .field("crossoverRate", crossoverRate).field("mutationRate", mutationRate)
                .field("mutationSigma", mutationSigma).field("blockMutationRate", blockMutationRate)
                .field("elitism", elitism).field("selection", selection.name())
                .field("tournamentSize", tournamentSize).field("crossover", crossover.name())
                .field("threads", threads).field("epochMonths", epochMonths).field("maxAgents", maxAgents)
                .field("upgradeWindow", upgradeWindow);
        w.name("weights").array(weights);
        if (founder != null) {
            w.name("founder").array(founder);
        }
        w.field("parentRunId", parentRunId);
        w.endObject();
    }

    public String toJson() {
        JsonWriter w = new JsonWriter(1024);
        write(w);
        return w.toString();
    }

    public RunConfig copy() {
        return fromJson(toJson());
    }
}
