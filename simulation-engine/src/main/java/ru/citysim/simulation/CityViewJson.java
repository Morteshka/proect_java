package ru.citysim.simulation;

import java.util.Base64;
import java.util.BitSet;
import java.util.List;
import ru.citysim.model.Category;
import ru.citysim.model.catalog.BuildingType;
import ru.citysim.model.json.JsonWriter;
import ru.citysim.model.world.Agents;
import ru.citysim.model.world.Building;
import ru.citysim.model.world.CityMap;
import ru.citysim.model.world.Tiles;

/**
 * JSON для клиента: полный снапшот карты, изменения за тик, оверлеи кварталов и инспектор.
 * Массивы клеток передаются base64 (по байту на клетку), чтобы не раздувать трафик.
 */
public final class CityViewJson {

    private static final Category[] OVERLAY_SERVICES = {Category.HEALTH, Category.POLICE, Category.FIRE,
        Category.EDUCATION, Category.COMMERCE, Category.LEISURE, Category.MILITARY, Category.FINANCE, Category.SANITATION};

    private CityViewJson() { }

    /** Полный снапшот для отрисовки. */
    public static String snapshot(City c, String type) {
        CityMap m = c.map;
        JsonWriter w = new JsonWriter(m.size() * 6 + c.buildings.size() * 40 + 4096);
        w.beginObject();
        w.field("type", type);
        header(w, c);
        w.field("w", m.w).field("h", m.h);
        w.field("centerX", c.centerX).field("centerY", c.centerY);
        w.field("districtSize", 8).field("dw", c.districts.dw).field("dh", c.districts.dh);
        w.field("terrain", b64(m.terrain));
        w.field("resource", b64(m.resource));
        w.field("road", b64(m.road));
        w.field("roadKind", b64(m.roadKind));
        w.field("traffic", traffic(c));
        w.name("buildings").beginArray();
        for (Building b : c.buildings) {
            building(w, b);
        }
        w.endArray();
        w.name("metrics");
        c.sample.write(w);
        w.name("overlays");
        overlays(w, c);
        w.name("events").beginArray();
        List<CityEvent> log = c.log;
        for (int k = Math.max(0, log.size() - 60); k < log.size(); k++) {
            event(w, log.get(k));
        }
        w.endArray();
        w.endObject();
        return w.toString();
    }

    /** Изменения за прошедший тик (с момента {@link City#clearChanges()}). */
    public static String delta(City c, boolean withOverlays) {
        CityMap m = c.map;
        JsonWriter w = new JsonWriter(8192);
        w.beginObject();
        w.field("type", "tick");
        header(w, c);
        w.name("metrics");
        c.sample.write(w);
        BitSet tiles = c.changedTiles;
        w.name("tiles").beginArray();
        for (int i = tiles.nextSetBit(0); i >= 0; i = tiles.nextSetBit(i + 1)) {
            w.beginArray().value(i).value(m.terrain[i]).value(m.road[i]).value(m.roadKind[i]).endArray();
        }
        w.endArray();
        w.name("buildings").beginArray();
        BitSet bs = c.changedBuildings;
        for (int id = bs.nextSetBit(0); id >= 0; id = bs.nextSetBit(id + 1)) {
            Building b = c.building(id);
            if (b != null) {
                building(w, b);
            }
        }
        w.endArray();
        w.name("removed").beginArray();
        for (int id : c.removedBuildings) {
            w.value(id);
        }
        w.endArray();
        w.field("traffic", traffic(c));
        if (withOverlays) {
            w.name("overlays");
            overlays(w, c);
        }
        w.name("events").beginArray();
        for (CityEvent e : c.newEvents) {
            event(w, e);
        }
        w.endArray();
        w.endObject();
        return w.toString();
    }

    private static void header(JsonWriter w, City c) {
        w.field("railAxis", c.map.railAxis).field("railLine", c.map.railLine);
        w.name("busLines").beginArray();
        for (Transit.Line line : Transit.lines(c)) {
            w.beginArray().value(line.depot().id).value(line.home().id).value(line.destination().id).endArray();
        }
        w.endArray();
        w.field("tick", c.tick).field("epoch", c.epoch.ordinal()).field("epochId", c.epoch.name())
                .field("epochTitle", c.spec().title).field("monthsInEpoch", c.monthsInEpoch())
                .field("date", CityEvent.date(c.tick)).field("thresholdReached", c.thresholdReached)
                .field("failed", c.failed).field("tax", c.taxRate());
    }

    private static void building(JsonWriter w, Building b) {
        w.beginArray().value(b.id).value(b.type).value(b.x).value(b.y).value(b.state)
                .value(b.residents).value(b.workers).value(b.users).value(b.upgradeAt).endArray();
    }

    static void event(JsonWriter w, CityEvent e) {
        w.beginObject().field("tick", e.tick()).field("type", e.type()).field("text", e.text())
                .field("x", e.x()).field("y", e.y()).field("severity", e.severity()).endObject();
    }

    /** Загрузка дорог по клеткам: байт = min(255, v/c · 100). */
    private static String traffic(City c) {
        CityMap m = c.map;
        byte[] t = new byte[m.size()];
        for (int i = 0; i < t.length; i++) {
            if (m.road[i] > 0) {
                int v = Math.min(255, Math.round(c.congestion[i] * 100));
                t[i] = (byte) v;
            }
        }
        return b64(t);
    }

    private static void overlays(JsonWriter w, City c) {
        int dc = c.districts.count;
        w.beginObject();
        w.name("population").beginArray();
        for (int d = 0; d < dc; d++) {
            w.value(c.popD[d]);
        }
        w.endArray();
        w.name("happiness").beginArray();
        for (int d = 0; d < dc; d++) {
            w.round(c.happinessIn(d), 2);
        }
        w.endArray();
        w.name("crime").beginArray();
        for (int d = 0; d < dc; d++) {
            w.round(c.crime[d], 2);
        }
        w.endArray();
        w.name("noise").beginArray();
        for (float level : c.noise) w.round(level, 2);
        w.endArray();
        w.name("pollution").beginArray();
        for (int d = 0; d < dc; d++) {
            w.round(c.pollution[d], 2);
        }
        w.endArray();
        for (Category cat : OVERLAY_SERVICES) {
            w.name(cat.name().toLowerCase()).beginArray();
            for (int d = 0; d < dc; d++) {
                w.round(c.coverage(cat, d), 2);
            }
            w.endArray();
        }
        // Функциональные зоны города по кварталам: 0 центр, 1 промзона, 2 сельхозугодья, 3 жильё, 4 край промзоны
        w.name("land").beginArray();
        int ds = ru.citysim.model.world.Districts.SIZE;
        int dw = c.districts.dw;
        for (int d = 0; d < dc; d++) {
            w.value(Zones.of(c, (d % dw) * ds + ds / 2, (d / dw) * ds + ds / 2));
        }
        w.endArray();
        w.name("minutes").beginObject();
        for (Category cat : OVERLAY_SERVICES) {
            w.name(cat.name().toLowerCase()).beginArray();
            for (int d = 0; d < dc; d++) {
                float t = c.serviceMinutes(cat, d);
                if (t >= City.INF) {
                    w.value(-1);
                } else {
                    w.round(t, 1);
                }
            }
            w.endArray();
        }
        w.endObject();
        w.endObject();
    }

    /** Инспектор клетки: здание, жители, дорога, квартал. */
    public static String inspect(City c, int x, int y) {
        CityMap m = c.map;
        JsonWriter w = new JsonWriter(4096);
        w.beginObject();
        if (!m.inside(x, y)) {
            w.field("error", "вне карты").endObject();
            return w.toString();
        }
        int i = m.idx(x, y);
        int d = c.districts.of(i);
        w.field("x", x).field("y", y);
        w.field("terrain", Tiles.TERRAIN_NAMES[m.terrain[i]]);
        w.field("resource", Tiles.RESOURCE_NAMES[m.resource[i]]);
        w.name("district").beginObject().field("index", d).field("population", c.popD[d])
                .fieldRound("happiness", c.happinessIn(d), 2).fieldRound("crime", c.crime[d], 2)
                .fieldRound("pollution", c.pollution[d], 2).fieldRound("noise", c.noise[d], 2);
        w.name("coverage").beginObject();
        for (Category cat : OVERLAY_SERVICES) {
            if (!Double.isNaN(c.spec().serviceMinutes(cat))) {
                float t = c.serviceMinutes(cat, d);
                w.name(cat.title()).beginObject().fieldRound("coverage", c.coverage(cat, d), 2)
                        .fieldRound("minutes", t >= City.INF ? -1 : t, 1)
                        .field("limit", c.spec().serviceMinutes(cat)).endObject();
            }
        }
        w.endObject().endObject();
        if (m.road[i] > 0) {
            byte kind = m.roadKind[i];
            String name = c.catalog.road(m.road[i]).name;
            if (kind == Tiles.RK_HIGHWAY_X || kind == Tiles.RK_HIGHWAY_Y) {
                name = "Магистраль (" + name.toLowerCase() + ")";
            } else if (Tiles.highway(kind)) {
                name = "Развязка магистрали";
            } else if (kind == Tiles.RK_ROUNDABOUT) {
                name = "Кольцевая развязка";
            } else if (kind == Tiles.RK_RAMP) {
                name = "Съезд с магистрали";
            }
            w.name("road").beginObject().field("level", m.road[i]).field("kind", kind)
                    .field("name", name)
                    .fieldRound("load", c.load[i], 1)
                    .fieldRound("capacity", Traffic.capacity(c, i, Traffic.parkingDeficit(c)), 0)
                    .fieldRound("congestion", c.congestion[i], 2).endObject();
        }
        Building b = c.building(m.buildingAt[i]);
        if (b != null) {
            BuildingType t = c.type(b);
            w.name("building").beginObject().field("id", b.id).field("type", t.id).field("name", t.name)
                    .field("description", t.description).field("category", t.category.title())
                    .field("epoch", c.catalog.epoch(t.epoch).title)
                    .field("state", b.state == Building.ACTIVE ? "работает"
                            : b.state == Building.CONSTRUCTING ? "строится" : "модернизируется")
                    .field("builtYear", b.builtTick / 12 + 1).field("residents", b.residents)
                    .field("residentsMax", t.residents).field("workers", b.workers).field("jobs", t.jobs)
                    .field("users", b.users).field("capacity", t.capacity)
                    .field("upgradeTo", t.upgradeTo == null ? null : c.catalog.type(t.upgradeTo).name)
                    .field("upgradeAt", b.upgradeAt >= 0 ? CityEvent.date(b.upgradeAt) : null);
            w.name("people").beginArray();
            Agents a = c.agents;
            int shown = 0;
            for (int k = 0; k < a.count && shown < 12; k++) {
                if (!a.alive(k)) {
                    continue;
                }
                String role = null;
                if (a.home[k] == b.id) {
                    role = "живёт";
                } else if (a.job[k] == b.id) {
                    role = "работает";
                } else if (a.school[k] == b.id) {
                    role = a.has(k, Agents.JAILED) ? "отбывает срок" : "учится";
                }
                if (role == null) {
                    continue;
                }
                shown++;
                Building job = c.building(a.job[k]);
                w.beginObject().field("id", k).field("age", a.ageMonths[k] / 12)
                        .field("female", a.has(k, Agents.FEMALE)).field("role", role)
                        .field("job", job == null ? null : c.type(job).name)
                        .fieldRound("happiness", a.happiness[k], 2)
                        .field("sick", a.has(k, Agents.SICK)).field("criminal", a.has(k, Agents.CRIMINAL))
                        .field("education", a.education[k] & 0xFF).endObject();
            }
            w.endArray();
            w.endObject();
        }
        w.endObject();
        return w.toString();
    }

    private static String b64(byte[] bytes) {
        return Base64.getEncoder().encodeToString(bytes);
    }
}
