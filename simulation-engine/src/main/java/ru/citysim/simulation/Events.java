package ru.citysim.simulation;

import java.util.ArrayList;
import java.util.List;
import ru.citysim.model.Category;
import ru.citysim.model.Epoch;
import ru.citysim.model.Rng;
import ru.citysim.model.catalog.BuildingType;
import ru.citysim.model.catalog.EpochSpec;
import ru.citysim.model.world.Agents;
import ru.citysim.model.world.Building;

/**
 * Случайные события по seed города. Вероятности зависят от показателей: плотности,
 * доступности медицины и пожарных, преступности, довольства, силы армии.
 */
final class Events {

    private static final int[] MILESTONES = {50, 100, 250, 500, 1000, 2500, 5000, 10000, 15000};

    private Events() { }

    static void run(City c) {
        c.mood *= 0.85;
        if (Math.abs(c.mood) < 0.001) {
            c.mood = 0;
        }
        int pop = c.population();
        if (pop == 0) {
            return;
        }
        EpochSpec es = c.spec();
        Rng rng = c.rng;
        fires(c, es, rng);
        epidemic(c, rng);
        raid(c, es, rng);
        riot(c, rng);
        accidents(c, rng);
        if (c.avgCongestion > 1.4 && c.tick - c.lastCollapseLog > 60) {
            c.lastCollapseLog = c.tick;
            c.event("traffic", "коллапс транспорта: дороги стоят в пробках", c.centerX, c.centerY, 2);
            c.mood -= 0.02;
        }
        while (c.populationMilestone < MILESTONES.length && pop >= MILESTONES[c.populationMilestone]) {
            c.event("population", "население достигло " + MILESTONES[c.populationMilestone] + " жителей",
                    c.centerX, c.centerY, 1);
            c.populationMilestone++;
        }
    }

    private static void fires(City c, EpochSpec es, Rng rng) {
        if (es.fireRate <= 0) {
            return;
        }
        List<Building> burned = null;
        for (Building b : c.buildings) {
            if (!b.operating()) {
                continue;
            }
            BuildingType t = c.type(b);
            if (t.category == Category.ADMIN) {
                continue;
            }
            double p = es.fireRate * (t.category == Category.HOUSING ? 1.0 : 0.7);
            if (!rng.chance(p)) {
                continue;
            }
            double cover = c.coverage(Category.FIRE, b.district);
            if (rng.chance(0.35 + 0.6 * cover)) {
                if (t.category != Category.HOUSING) {
                    c.event("fire", "пожар потушен: " + t.name, b.x, b.y, 0);
                }
            } else {
                if (burned == null) {
                    burned = new ArrayList<>();
                }
                burned.add(b);
            }
        }
        if (burned == null) {
            return;
        }
        Agents a = c.agents;
        for (Building b : burned) {
            for (int i = 0; i < a.count; i++) {
                if (a.alive(i) && a.home[i] == b.id && rng.chance(0.08)) {
                    c.removeAgent(i, City.CAUSE_OTHER);
                }
            }
            c.event("fire", "пожар уничтожил здание: " + c.type(b).name, b.x, b.y, 2);
            c.removeBuilding(b);
            c.mood -= 0.03;
        }
    }

    private static void epidemic(City c, Rng rng) {
        if (c.tick <= c.epidemicUntil) {
            // Идёт эпидемия: умирают больные, учёные и мастера — развитие откатывается
            double health = Math.min(1, c.capFactor[Category.HEALTH.ordinal()]);
            int pop = c.population();
            int deaths = (int) Math.round(pop * 0.004 * (1.2 - health));
            killRandom(c, deaths, City.CAUSE_DISEASE);
            c.knowledgeEpoch = Math.max(0, c.knowledgeEpoch * (1 - 0.02 * (1.2 - health)));
            c.mood -= 0.02;
            if (c.tick == c.epidemicUntil) {
                c.event("epidemic", "эпидемия отступила" + (health > 0.7 ? ": врачи справились" : ", унеся много жизней"),
                        c.centerX, c.centerY, 1);
            }
            return;
        }
        int pop = c.population();
        int housing = 0;
        for (Building b : c.byCat[Category.HOUSING.ordinal()]) {
            housing += c.type(b).residents;
        }
        double crowding = pop / (double) Math.max(1, housing);
        double health = Math.min(1, c.capFactor[Category.HEALTH.ordinal()]);
        double p = 0.003 + 0.01 * Math.max(0, crowding - 0.9) + 0.006 * (1 - health);
        if (pop < 20) {
            p *= 0.3;
        }
        if (rng.chance(p)) {
            c.epidemicUntil = c.tick + 3 + rng.nextInt(4);
            c.event("epidemic", "эпидемия: болезнь быстро распространяется, люди умирают, знания теряются",
                    c.centerX, c.centerY, 2);
            c.mood -= 0.05;
        }
    }

    private static void raid(City c, EpochSpec es, Rng rng) {
        int pop = c.population();
        if (pop <= 25 || !rng.chance(es.raidRate)) {
            return;
        }
        double strength = (0.6 + rng.nextDouble() * 0.9) * (8 + pop * 0.08);
        double defense = 0;
        for (Building b : c.byCat[Category.MILITARY.ordinal()]) {
            if (b.operating()) {
                defense += c.type(b).strength * Services.staffing(b, c.type(b));
            }
        }
        for (Building b : c.byCat[Category.POLICE.ordinal()]) {
            if (b.operating()) {
                defense += b.workers * 0.6;
            }
        }
        if (c.epoch == Epoch.PRIMITIVE) {
            defense += c.workforce * 0.05;
        }
        String label = c.epoch.ordinal() <= Epoch.MEDIEVAL.ordinal() ? "набег соседей" : "вооружённый конфликт";
        int x = c.rng.chance(0.5) ? 0 : c.map.w - 1;
        int y = c.rng.nextInt(c.map.h);
        if (defense >= strength) {
            c.event("raid", label + " отбит армией", c.centerX, c.centerY, 1);
            return;
        }
        double loss = Math.min(0.5, (strength - defense) / strength);
        int kills = (int) (pop * 0.05 * loss) + 1;
        killRandom(c, kills, City.CAUSE_OTHER);
        int destroy = (int) (loss * 3);
        for (int k = 0; k < destroy && c.buildings.size() > 2; k++) {
            Building b = c.buildings.get(rng.nextInt(c.buildings.size()));
            if (c.type(b).category != Category.ADMIN) {
                c.removeBuilding(b);
            }
        }
        c.materials *= 1 - 0.3 * loss;
        c.food *= 1 - 0.25 * loss;
        c.mood -= 0.08 * loss;
        c.event("raid", label + ": погибли " + kills + ", разрушено зданий: " + destroy, x, y, 2);
    }

    private static void riot(City c, Rng rng) {
        int pop = c.population();
        double suppress = 0.5 * c.capFactor[Category.POLICE.ordinal()] + 0.6 * c.capFactor[Category.MILITARY.ordinal()];
        double damage = 1 - Math.min(1, suppress);
        if (c.tick <= c.riotUntil) {
            // Беспорядки на улицах: погромы, жертвы, казна и знания тают; армия и полиция сдерживают толпу
            double scale = c.revolution ? 2.0 : 1.0;
            int kills = (int) (pop * 0.004 * damage * scale);
            killRandom(c, kills, City.CAUSE_CRIME);
            if (rng.chance(damage * 0.35 * scale)) {
                List<Building> shops = c.byCat[Category.COMMERCE.ordinal()];
                if (!shops.isEmpty()) {
                    c.removeBuilding(shops.get(rng.nextInt(shops.size())));
                }
            }
            if (c.spec().money) {
                c.money -= pop * 0.3 * damage * scale;
            }
            c.knowledgeEpoch = Math.max(0, c.knowledgeEpoch * (1 - 0.012 * scale * (0.3 + damage)));
            c.mood -= 0.02 * scale;
            // Подавить вовремя не удалось — бунт перерастает в революцию
            if (!c.revolution && damage > 0.5 && c.avgHappiness < 0.33 && rng.chance(0.12)) {
                c.revolution = true;
                c.riotUntil = c.tick + 3 + rng.nextInt(4);
                c.knowledgeEpoch *= 0.8;
                if (c.spec().money) {
                    c.money *= 0.7;
                }
                c.event("riot", "революция: власть свергнута, город отброшен в развитии", c.centerX, c.centerY, 2);
            } else if (c.tick == c.riotUntil) {
                c.event("riot", c.revolution ? "революция закончилась, город восстанавливается"
                        : damage < 0.4 ? "беспорядки подавлены полицией и армией" : "беспорядки утихли сами", c.centerX, c.centerY, 1);
                c.revolution = false;
            }
            return;
        }
        // Недовольство и преступность разжигают бунт; совсем спокойный город бунтует редко
        double pr = 0.0025 + 0.2 * Math.max(0, 0.55 - c.avgHappiness) + 0.3 * c.avgCrime;
        if (pop < 80 || !rng.chance(pr)) {
            return;
        }
        c.riotUntil = c.tick + 1 + (int) Math.round(damage * 4) + rng.nextInt(2);
        c.revolution = false;
        c.mood -= 0.05 * damage;
        c.event("riot", "бунт недовольных: толпы на улицах, армия и полиция пытаются сдержать беспорядки",
                c.centerX, c.centerY, 2);
    }

    static void killRandom(City c, int count, int cause) {
        Agents a = c.agents;
        for (int k = 0; k < count && c.population() > 0; k++) {
            for (int tries = 0; tries < 20; tries++) {
                int i = c.rng.nextInt(a.count);
                if (a.alive(i) && !a.has(i, Agents.JAILED)) {
                    c.removeAgent(i, cause);
                    break;
                }
            }
        }
    }

    /**
     * ДТП: чем больше пробок и преступности (лихачи, угоны), тем чаще. На место едут полиция и скорая;
     * без медицины рядом пострадавший может погибнуть.
     */
    private static void accidents(City c, Rng rng) {
        if (c.epoch.ordinal() < Epoch.INDUSTRIAL.ordinal() || c.roads.n == 0) {
            return;
        }
        double p = Math.min(0.35, 0.03 + 0.25 * Math.max(0, c.avgCongestion - 0.3) + 0.6 * c.avgCrime);
        if (!rng.chance(p)) {
            return;
        }
        int best = -1;
        double worst = -1;
        for (int k = 0; k < 12; k++) {
            int t = c.roads.tileOfNode[rng.nextInt(c.roads.n)];
            double v = c.congestion[t] + rng.nextDouble() * 0.2;
            if (v > worst) {
                worst = v;
                best = t;
            }
        }
        int x = c.map.x(best);
        int y = c.map.y(best);
        boolean highway = ru.citysim.model.world.Tiles.highway(c.map.roadKind[best]);
        double cover = c.coverage(Category.HEALTH, c.districts.of(best));
        int dead = 0;
        if (rng.chance(0.35 * (1 - cover) + 0.05)) {
            Agents a = c.agents;
            for (int k = 0; k < 20 && dead == 0; k++) {
                int i = rng.nextInt(Math.max(1, a.count));
                if (a.alive(i) && a.ageMonths[i] >= 18 * 12) {
                    c.removeAgent(i, City.CAUSE_OTHER);
                    dead++;
                }
            }
        }
        c.mood -= 0.004 + dead * 0.004;
        c.event("accident", (highway ? "авария на магистрали" : "ДТП на улице") + ": на место выехали полиция и скорая"
                + (dead > 0 ? ", один человек погиб" : ", пострадавших увезли в больницу"), x, y, 0);
    }
}
