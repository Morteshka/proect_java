package ru.citysim.api.web;

import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import ru.citysim.api.core.RunJson;
import ru.citysim.model.catalog.Catalog;
import ru.citysim.model.json.JsonWriter;
import ru.citysim.model.world.CityMap;
import ru.citysim.simulation.SimSettings;

/** Справочные данные: каталог эпох и зданий, схема генома, возможности сервера. */
@RestController
@RequestMapping(path = "/api", produces = MediaType.APPLICATION_JSON_VALUE)
public class InfoController {

    private final Catalog catalog;

    public InfoController(Catalog catalog) {
        this.catalog = catalog;
    }

    @GetMapping("/catalog")
    public String catalog() {
        return catalog.json();
    }

    @GetMapping("/genome/schema")
    public String schema() {
        return RunJson.schema();
    }

    @GetMapping("/system")
    public String system() {
        Runtime rt = Runtime.getRuntime();
        return new JsonWriter(256).beginObject()
                .field("processors", rt.availableProcessors())
                .field("maxMemoryMb", rt.maxMemory() / (1024 * 1024))
                .field("minMapSize", CityMap.MIN_SIZE).field("maxMapSize", CityMap.MAX_SIZE)
                .field("maxAgents", SimSettings.MAX_AGENTS_LIMIT)
                .field("java", System.getProperty("java.version"))
                .endObject().toString();
    }
}
