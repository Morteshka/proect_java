package ru.citysim.api.core;

import java.util.List;
import ru.citysim.model.catalog.Catalog;
import ru.citysim.simulation.City;
import ru.citysim.simulation.CityFactory;
import ru.citysim.simulation.EpochRun;
import ru.citysim.simulation.GenomeSchema;

/**
 * История города как цепочка глав-эпох. Все переходы делаются одинаково для оценки эволюцией,
 * записи чемпиона и живого просмотра — поэтому они дают один и тот же город.
 */
public final class Story {

    private Story() { }

    /** Стартовый мир: рельеф по seed и первобытная стоянка. */
    public static City begin(RunConfig cfg, Catalog catalog) {
        double[] founder = cfg.founder != null ? cfg.founder : GenomeSchema.defaults();
        return CityFactory.create(catalog, cfg.simulation(), cfg.width, cfg.height, cfg.seed, founder);
    }

    /** Начать главу: город берёт геном и seed чемпиона эпохи (то же, что EpochRun.prepare без копии). */
    public static void enter(City city, Chapter ch) {
        city.setGenome(ch.genes());
        city.reseed(ch.seed());
        city.resetStats();
    }

    /** Глава прожита: порог эпохи удержан, город провалился или вышел срок. */
    public static boolean done(City city) {
        return EpochRun.finished(city, true);
    }

    /** Закрыть главу: переход в следующую эпоху (если она есть). */
    public static void close(City city) {
        if (!city.epoch().isLast()) {
            city.advanceEpoch(city.epoch().next());
        }
    }

    /** Восстановить город на начало следующей непройденной эпохи, проиграв все главы. */
    public static City rebuild(RunConfig cfg, Catalog catalog, List<Chapter> chapters) {
        City city = begin(cfg, catalog);
        for (Chapter ch : chapters) {
            enter(city, ch);
            while (!done(city)) {
                city.step();
            }
            if (city.epoch().isLast()) {
                break;
            }
            close(city);
        }
        return city;
    }
}
