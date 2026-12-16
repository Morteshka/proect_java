import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import ru.citysim.model.catalog.Catalog;
import ru.citysim.simulation.CityFactory;
import ru.citysim.simulation.CityViewJson;
import ru.citysim.simulation.GenomeSchema;
import ru.citysim.simulation.SimSettings;

/** Снимок IV эпохи для scripts/preview-crisis.mjs без сервера Spring. */
public class CrisisMap {
    public static void main(String[] args) throws IOException {
        var catalog = Catalog.defaults();
        var settings = new SimSettings(15000, 48, 300);
        Files.createDirectories(Path.of("target"));
        for (int seed = 1; seed <= 30; seed++) {
            var city = CityFactory.create(catalog, settings, 48, 48, seed, GenomeSchema.defaults());
            for (int month = 0; month < 1100 && !city.failed(); month++) {
                city.step();
                if (city.epoch().ordinal() == 3 && city.population() > 500 && city.tick() > 550) {
                    Files.writeString(Path.of("target/city.json"), CityViewJson.snapshot(city, "snapshot"));
                    Files.writeString(Path.of("target/catalog.json"), catalog.json());
                    System.out.printf("Seed %d, month %d, population %d, buildings %d%n",
                            seed, city.tick(), city.population(), city.buildings().size());
                    return;
                }
                if (city.thresholdReached()) {
                    if (city.epoch().ordinal() == 3) break;
                    city.advanceEpoch(city.epoch().next());
                }
            }
        }
        throw new IllegalStateException("Нет подходящего города IV эпохи");
    }
}
