package ru.citysim.api.persistence;

import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import ru.citysim.model.catalog.BuildingType;
import ru.citysim.model.catalog.Catalog;
import ru.citysim.model.catalog.EpochSpec;
import ru.citysim.model.json.JsonWriter;

/**
 * При старте переносит каталог эпох, зданий и цепочек апгрейда в таблицы epoch, building_type
 * и upgrade_rule — чтобы каталог был виден и в базе (источник истины — catalog.json).
 */
@Component
@Profile("!memory")
public class CatalogSync implements CommandLineRunner {

    private static final Logger LOG = LoggerFactory.getLogger(CatalogSync.class);

    private final JdbcTemplate jdbc;
    private final Catalog catalog;

    public CatalogSync(JdbcTemplate jdbc, Catalog catalog) {
        this.jdbc = jdbc;
        this.catalog = catalog;
    }

    @Override
    public void run(String... args) {
        for (ru.citysim.model.Epoch e : ru.citysim.model.Epoch.values()) {
            EpochSpec s = catalog.epoch(e);
            String data = new JsonWriter(512).beginObject().field("knowledgeThreshold", s.knowledgeThreshold)
                    .field("wellbeingThreshold", s.wellbeingThreshold).field("minPopulation", s.minPopulation)
                    .field("holdMonths", s.holdMonths).field("lifeExpectancy", s.lifeExpectancy)
                    .field("money", s.money).field("roadLevel", e.roadLevel()).endObject().toString();
            jdbc.update("INSERT INTO epoch(id, idx, title, data) VALUES (?, ?, ?, ?::jsonb) ON CONFLICT (id) DO UPDATE "
                    + "SET idx = EXCLUDED.idx, title = EXCLUDED.title, data = EXCLUDED.data", e.name(), e.ordinal(),
                    s.title, data);
        }
        for (BuildingType t : catalog.types()) {
            String data = new JsonWriter(512).beginObject().field("residents", t.residents).field("jobs", t.jobs)
                    .field("capacity", t.capacity).field("costMaterials", t.costMaterials)
                    .field("costMoney", t.costMoney).field("upkeep", t.upkeep).field("food", t.food)
                    .field("materials", t.materials).field("knowledge", t.knowledge).field("wage", t.wage)
                    .field("pollution", t.pollution).field("description", t.description).endObject().toString();
            jdbc.update("INSERT INTO building_type(id, idx, epoch, category, name, w, h, data) "
                    + "VALUES (?, ?, ?, ?, ?, ?, ?, ?::jsonb) ON CONFLICT (id) DO UPDATE SET idx = EXCLUDED.idx, "
                    + "epoch = EXCLUDED.epoch, category = EXCLUDED.category, name = EXCLUDED.name, w = EXCLUDED.w, "
                    + "h = EXCLUDED.h, data = EXCLUDED.data", t.id, t.index, t.epoch.name(), t.category.name(),
                    t.name, t.w, t.h, data);
        }
        for (BuildingType t : catalog.types()) {
            if (t.upgradeTo != null) {
                jdbc.update("INSERT INTO upgrade_rule(from_type, to_type) VALUES (?, ?) ON CONFLICT (from_type) "
                        + "DO UPDATE SET to_type = EXCLUDED.to_type", t.id, t.upgradeTo);
            }
        }
        Map<String, Object> counts = jdbc.queryForMap("SELECT (SELECT count(*) FROM epoch) AS epochs, "
                + "(SELECT count(*) FROM building_type) AS buildings");
        LOG.info("Каталог в базе: эпох {}, типов зданий {}", counts.get("epochs"), counts.get("buildings"));
    }
}
