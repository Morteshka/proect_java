package ru.citysim.model.catalog;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import ru.citysim.model.Category;
import ru.citysim.model.Epoch;
import ru.citysim.model.json.Json;
import ru.citysim.model.json.JsonWriter;

/**
 * Каталог эпох, дорог и зданий. Хранится как данные (catalog.json), поэтому новое здание
 * или эпоха добавляются без правки движка.
 */
@SuppressWarnings("unchecked")
public final class Catalog {

    public static final String RESOURCE = "/ru/citysim/model/catalog.json";

    private final List<BuildingType> types;
    private final Map<String, BuildingType> byId = new HashMap<>();
    private final EpochSpec[] epochs;
    private final RoadSpec[] roads;
    /** [эпоха][категория] → актуальный тип здания или null. */
    private final BuildingType[][] current;
    private final String json;
    /** [основной тип] → он сам и все его варианты. */
    private final List<BuildingType>[] variants;

    private static volatile Catalog defaultCatalog;

    public static Catalog defaults() {
        Catalog c = defaultCatalog;
        if (c == null) {
            synchronized (Catalog.class) {
                c = defaultCatalog;
                if (c == null) {
                    c = load();
                    defaultCatalog = c;
                }
            }
        }
        return c;
    }

    public static Catalog load() {
        try (InputStream in = Catalog.class.getResourceAsStream(RESOURCE)) {
            if (in == null) {
                throw new IllegalStateException("Не найден ресурс " + RESOURCE);
            }
            return parse(new String(in.readAllBytes(), StandardCharsets.UTF_8));
        } catch (IOException e) {
            throw new IllegalStateException("Не удалось прочитать каталог", e);
        }
    }

    public static Catalog parse(String text) {
        return new Catalog(Json.obj(Json.parse(text)));
    }

    private Catalog(Map<String, Object> root) {
        Epoch[] all = Epoch.values();
        epochs = new EpochSpec[all.length];
        for (Object o : Json.arr(root.get("epochs"))) {
            Map<String, Object> m = Json.obj(o);
            Epoch e = Epoch.valueOf(Json.str(m, "id", ""));
            double[] svc = new double[Category.COUNT];
            java.util.Arrays.fill(svc, Double.NaN);
            Map<String, Object> sm = Json.obj(m.get("serviceMinutes"));
            for (Map.Entry<String, Object> en : sm.entrySet()) {
                svc[Category.valueOf(en.getKey()).ordinal()] = ((Number) en.getValue()).doubleValue();
            }
            epochs[e.ordinal()] = new EpochSpec(e, Json.str(m, "title", e.title()), Json.str(m, "description", ""),
                    Json.num(m, "knowledgeThreshold", 100), Json.num(m, "wellbeingThreshold", 0.5),
                    Json.integer(m, "minPopulation", 20), Json.integer(m, "holdMonths", 6),
                    Json.num(m, "lifeExpectancy", 50), Json.num(m, "diseaseRate", 0.005),
                    Json.num(m, "fireRate", 0.0005), Json.num(m, "raidRate", 0.002),
                    Json.num(m, "birthRate", 0.02), Json.num(m, "immigration", 0.0),
                    Json.bool(m, "money", true), Json.num(m, "moneyGrant", 0),
                    Json.num(m, "foodPrice", 0), Json.num(m, "materialPrice", 0),
                    Json.integer(m, "workAge", 16), Json.integer(m, "retireAge", 60),
                    Json.integer(m, "schoolAge", 6), Json.doubles(m.get("weights")), svc);
            epochs[e.ordinal()].minEmployment = Json.num(m, "minEmployment", 0);
            epochs[e.ordinal()].minHealth = Json.num(m, "minHealth", 0);
            epochs[e.ordinal()].maxCrime = Json.num(m, "maxCrime", 1);
        }
        for (int k = 0; k < epochs.length; k++) {
            if (epochs[k] == null) {
                throw new IllegalStateException("В каталоге нет эпохи " + all[k]);
            }
        }

        List<Object> roadList = Json.arr(root.get("roads"));
        roads = new RoadSpec[roadList.size() + 1];
        for (Object o : roadList) {
            Map<String, Object> m = Json.obj(o);
            int level = Json.integer(m, "level", 1);
            roads[level] = new RoadSpec(level, Json.str(m, "name", ""), Json.str(m, "transport", ""),
                    Json.num(m, "minutesPerTile", 1), Json.num(m, "capacity", 500),
                    Json.num(m, "costMaterials", 1), Json.num(m, "costMoney", 0), Json.num(m, "upkeep", 0));
        }

        List<BuildingType> list = new ArrayList<>();
        Map<String, Map<String, Object>> raw = new HashMap<>();
        for (Object o : Json.arr(root.get("buildings"))) {
            Map<String, Object> m = Json.obj(o);
            String base = Json.str(m, "variantOf", null);
            if (base != null) {
                // Вариант наследует всё у основы, кроме того, что задано явно
                Map<String, Object> b = raw.get(base);
                if (b == null) {
                    throw new IllegalStateException("Вариант " + Json.str(m, "id", "?") + " раньше основы " + base);
                }
                Map<String, Object> merged = new HashMap<>(b);
                merged.remove("description");
                merged.putAll(m);
                m = merged;
            }
            raw.put(Json.str(m, "id", ""), m);
            BuildingType t = new BuildingType(list.size(), Json.str(m, "id", null), Json.str(m, "name", ""),
                    Json.str(m, "description", ""), Category.valueOf(Json.str(m, "category", "")),
                    Epoch.valueOf(Json.str(m, "epoch", "")), Json.integer(m, "w", 1), Json.integer(m, "h", 1),
                    Json.integer(m, "residents", 0), Json.integer(m, "jobs", 0), Json.integer(m, "capacity", 0),
                    Json.num(m, "costMaterials", 0), Json.num(m, "costMoney", 0), Json.num(m, "upkeep", 0),
                    Json.integer(m, "buildMonths", 2), Json.num(m, "food", 0), Json.num(m, "materials", 0),
                    Json.num(m, "knowledge", 0), Json.num(m, "wage", 0), Json.num(m, "comfort", 0.5),
                    Json.num(m, "pollution", 0), Json.num(m, "price", 0), Json.num(m, "strength", 0),
                    Json.str(m, "upgradeTo", null));
            t.variantOf = base;
            if (byId.put(t.id, t) != null) {
                throw new IllegalStateException("Повтор id здания " + t.id);
            }
            list.add(t);
        }
        for (BuildingType t : list) {
            if (t.upgradeTo != null) {
                BuildingType u = byId.get(t.upgradeTo);
                if (u == null) {
                    throw new IllegalStateException("Неизвестный апгрейд " + t.upgradeTo + " у " + t.id);
                }
                if (u.w != t.w || u.h != t.h) {
                    throw new IllegalStateException("Апгрейд " + t.id + " → " + u.id + " меняет размер");
                }
                t.upgradeIndex = u.index;
            }
        }
        for (BuildingType t : list) {
            if (t.variantOf != null) {
                BuildingType b = byId.get(t.variantOf);
                if (b.w != t.w || b.h != t.h || b.category != t.category || b.epoch != t.epoch) {
                    throw new IllegalStateException("Вариант " + t.id + " должен совпадать с " + b.id + " по размеру, категории и эпохе");
                }
                t.primaryIndex = b.index;
            }
        }
        types = Collections.unmodifiableList(list);
        variants = new List[list.size()];
        for (BuildingType t : list) {
            int p = t.primaryIndex();
            if (variants[p] == null) {
                variants[p] = new ArrayList<>();
            }
            variants[p].add(t);
        }

        current = new BuildingType[all.length][Category.COUNT];
        for (Epoch e : all) {
            for (BuildingType t : types) {
                if (t.epoch.ordinal() <= e.ordinal() && !t.isVariant()) {
                    BuildingType prev = current[e.ordinal()][t.category.ordinal()];
                    if (prev == null || prev.epoch.ordinal() < t.epoch.ordinal()) {
                        current[e.ordinal()][t.category.ordinal()] = t;
                    }
                }
            }
        }
        json = toJson();
    }

    public List<BuildingType> types() {
        return types;
    }

    public BuildingType type(int index) {
        return types.get(index);
    }

    public BuildingType type(String id) {
        BuildingType t = byId.get(id);
        if (t == null) {
            throw new IllegalArgumentException("Нет здания " + id);
        }
        return t;
    }

    public EpochSpec epoch(Epoch e) {
        return epochs[e.ordinal()];
    }

    public RoadSpec road(int level) {
        return roads[level];
    }

    public int maxRoadLevel() {
        return roads.length - 1;
    }

    /** Самый новый тип категории, доступный в эпохе, или null (категория ещё не открыта). */
    public BuildingType typeFor(Category c, Epoch e) {
        return current[e.ordinal()][c.ordinal()];
    }

    /** Основной тип и его внешние варианты (для варианта — варианты его основы). */
    public List<BuildingType> variants(BuildingType t) {
        return variants[t.primaryIndex()];
    }

    /** Каталог в JSON для клиента. */
    public String json() {
        return json;
    }

    private String toJson() {
        JsonWriter w = new JsonWriter(16_384);
        w.beginObject();
        w.name("epochs").beginArray();
        for (EpochSpec s : epochs) {
            w.beginObject()
                    .field("id", s.epoch.name()).field("index", s.epoch.ordinal()).field("title", s.title)
                    .field("description", s.description).field("knowledgeThreshold", s.knowledgeThreshold)
                    .field("wellbeingThreshold", s.wellbeingThreshold).field("minPopulation", s.minPopulation)
                    .field("holdMonths", s.holdMonths).field("money", s.money)
                    .field("minEmployment", s.minEmployment).field("minHealth", s.minHealth).field("maxCrime", s.maxCrime)
                    .field("roadLevel", s.epoch.roadLevel()).field("transport", s.epoch.transportType().name());
            w.name("weights").array(s.weights);
            w.endObject();
        }
        w.endArray();
        w.name("roads").beginArray();
        for (int l = 1; l < roads.length; l++) {
            RoadSpec r = roads[l];
            w.beginObject().field("level", r.level).field("name", r.name).field("transport", r.transport)
                    .field("minutesPerTile", r.minutesPerTile).field("capacity", r.capacity).endObject();
        }
        w.endArray();
        w.name("categories").beginArray();
        for (Category c : Category.values()) {
            w.beginObject().field("id", c.name()).field("title", c.title()).field("service", c.isService()).endObject();
        }
        w.endArray();
        w.name("buildings").beginArray();
        for (BuildingType t : types) {
            w.beginObject().field("index", t.index).field("id", t.id).field("name", t.name)
                    .field("description", t.description).field("category", t.category.name())
                    .field("epoch", t.epoch.name()).field("w", t.w).field("h", t.h)
                    .field("residents", t.residents).field("jobs", t.jobs).field("capacity", t.capacity)
                    .field("costMaterials", t.costMaterials).field("costMoney", t.costMoney)
                    .field("upkeep", t.upkeep).field("food", t.food).field("materials", t.materials)
                    .field("knowledge", t.knowledge).field("wage", t.wage).field("pollution", t.pollution)
                    .field("upgradeTo", t.upgradeTo).field("variantOf", t.variantOf).endObject();
        }
        w.endArray();
        w.endObject();
        return w.toString();
    }
}
