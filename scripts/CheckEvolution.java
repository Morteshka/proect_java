import java.util.List;
import java.util.Arrays;
import java.util.Locale;
import java.util.concurrent.Executors;
import ru.citysim.evolution.*;
import ru.citysim.model.catalog.Catalog;
import ru.citysim.simulation.*;

/** Сквозная проверка отбора геномов без веб-сервера и базы данных. */
public class CheckEvolution {
    public static void main(String[] args) {
        var cfg = new EvolutionConfig(8, 3, 5, 2, .8, .14, .12, .08, 2, null, 3, null, 3);
        var pool = Executors.newFixedThreadPool(cfg.threads());
        try {
            int size = args.length > 0 ? Integer.parseInt(args[0]) : 64;
            long seed = args.length > 1 ? Long.parseLong(args[1]) : 42;
            var rng = new Random64(Random64.mix(seed, 77));
            var engine = new EvolutionEngine(cfg, seed, pool, new Control());
            var town = CityFactory.create(Catalog.defaults(), new SimSettings(15000,48,300),
                    size, size, seed, GenomeSchema.defaults());
            var parent = new Genome(GenomeSchema.defaults());
            for (int epoch = 0; epoch < 5; epoch++) {
                final City start = town;
                var initial = GeneticOperators.seeded(parent, cfg.populationSize(), cfg,
                        epoch == 0 ? 1.5 : 1, epoch == 0 ? .3 : .1, rng);
                var result = engine.runStage(epoch, initial, (g,ctx) -> {
                    var r = EpochRun.evaluate(start, g.toArray(), ctx.individualSeed(), null);
                    return new Evaluation(r.fitness(), r.reached(), r.failed(), r.metrics());
                }, new EvolutionListener() {
                    public void onGeneration(GenerationStats s, List<Individual> population) {
                        System.out.printf("Era %d, generation %d: mean %.4f, best %.4f%n",
                                start.epoch().ordinal()+1,s.generation(),s.average(),s.best());
                    }
                });
                var best = result.champion();
                var previous = parent.toArray();
                parent = best.genome();
                if (parent.size() != GenomeSchema.SIZE) throw new AssertionError("size");
                town = EpochRun.replay(start, parent.toArray(), best.seed());
                if (Math.abs(Fitness.compute(town, null).fitness()-best.fitness()) > 1e-8)
                    throw new AssertionError("Replay diverged");
                System.out.println("Replay OK: " + town.epoch() + ", population " + town.population());
                // Один и тот же старт и один seed оценки для обоих вариантов.
                // Ни одна из контрольных копий не участвует в отборе.
                var selected = parent.toArray();
                var before = EpochRun.evaluate(start, previous, seed, null);
                var after = EpochRun.evaluate(start, selected, seed, null);
                int changed = 0;
                for (int i = 0; i < selected.length; i++) {
                    if (previous[i] != selected[i]) changed++;
                }
                var restored = CityState.load(CityState.save(town), town.catalog(), town.settings());
                if (!Arrays.equals(restored.strategy().genes, selected)
                        || restored.rngState() != town.rngState() || restored.tick() != town.tick())
                    throw new AssertionError("CityState round trip diverged");
                System.out.printf(Locale.ROOT,
                        "Fixed seed %d: changed %d/%d, fitness %.6f -> %.6f, population %.0f -> %.0f, CityState OK%n",
                        seed, changed, selected.length, before.fitness(), after.fitness(),
                        before.metrics().get("population"), after.metrics().get("population"));
                if (!result.success()) {
                    System.out.println("Stage limit reached: " + Fitness.compute(town, null).metrics());
                    break;
                }
                if (!town.epoch().isLast()) town.advanceEpoch(town.epoch().next());
            }
        } finally {
            pool.shutdownNow();
        }
    }
}
