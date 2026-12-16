package ru.citysim.simulation;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import ru.citysim.model.Category;
import ru.citysim.model.catalog.Catalog;

/** Снимки разных эпох одного города для автономной демонстрации транспорта. */
public class UrbanSample {
    private static void snapshot(City c, String suffix) throws IOException {
        Files.writeString(Path.of("target/urban" + suffix + ".json"), CityViewJson.snapshot(c, "snapshot"));
    }

    public static void main(String[] args) throws IOException {
        var cat = Catalog.defaults();
        Files.createDirectories(Path.of("target"));
        Files.writeString(Path.of("target/urban-cat.json"), cat.json());
        for (int seed = 1; seed <= 7; seed++) {
            var c = CityFactory.create(cat, new SimSettings(15000, 48, 300), 48, 48, seed, GenomeSchema.defaults());
            int seen = -1;
            for (int m = 0; m < 1300 && !c.failed(); m++) {
                c.step();
                if (c.epoch.ordinal() != seen && c.monthsInEpoch() > 32) {
                    seen = c.epoch.ordinal();
                    snapshot(c, "-" + seen);
                }
                if (c.map.railAxis >= 0 && c.hwAxis >= 0
                        && c.byCat[Category.AIRPORT.ordinal()].stream().anyMatch(b -> b.operating() && b.workers > 0)
                        && !Transit.lines(c).isEmpty()) {
                    snapshot(c, "");
                    System.out.printf("Seed %d, month %d, %s, population %d, routes %d, rail %d, highway %d%n",
                            seed, c.tick, c.epoch, c.population(), Transit.lines(c).size(), c.map.railLine, c.hwLine);
                    return;
                }
                if (c.thresholdReached()) {
                    if (c.epoch.isLast()) break;
                    c.advanceEpoch(c.epoch.next());
                }
            }
        }
        throw new IllegalStateException("No suitable demo city");
    }
}
