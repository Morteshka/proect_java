package ru.citysim.simulation;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.BitSet;
import java.util.List;
import ru.citysim.model.Category;
import ru.citysim.model.Epoch;
import ru.citysim.model.Rng;
import ru.citysim.model.catalog.BuildingType;
import ru.citysim.model.catalog.Catalog;
import ru.citysim.model.catalog.EpochSpec;
import ru.citysim.model.world.Agents;
import ru.citysim.model.world.Building;
import ru.citysim.model.world.CityMap;
import ru.citysim.model.world.Districts;
import ru.citysim.model.world.RoadNetwork;
import ru.citysim.model.world.Tiles;

/**
 * Город целиком: карта, здания, жители, ресурсы и кэши подсистем.
 * Один тик = один месяц. Весь случайный выбор идёт через {@link #rng}, поэтому
 * при одинаковых seed и геноме город развивается одинаково.
 */
public final class City {

    /** Причины смерти/убыли для статистики. */
    static final int CAUSE_OLD = 0;
    static final int CAUSE_DISEASE = 1;
    static final int CAUSE_CRIME = 2;
    static final int CAUSE_OTHER = 3;
    static final int CAUSE_EMIGRATION = 4;

    static final float INF = RoadNetwork.INF;
    static final float INTRA_DISTRICT_MINUTES = 2f;

    final Catalog catalog;
    final SimSettings settings;
    final CityMap map;
    RoadNetwork roads;
    final Districts districts;
    final Agents agents;

    /** Здание по id; id не переиспользуются, снесённые — null. */
    Building[] bslots;
    int nextBuildingId;
    final List<Building> buildings;

    Rng rng;
    Strategy strategy;
    Epoch epoch;
    int tick;
    int epochStartTick;
    final int centerX;
    /** Секторы промзоны и сельхозугодий (вычисляются из карты при первом обращении). */
    int zoneIndustry = -1;
    int zoneFarm = -1;
    final int centerY;
    /** Начало дорожной сетки (клетка дороги у центра). */
    final int gridX;
    final int gridY;

    double food;
    double materials;
    double money;
    double knowledgeEpoch;
    double knowledgeTotal;
    double lastKnowledgeRate;

    int holdCounter;
    boolean thresholdReached;
    int thresholdTick = -1;
    boolean failed;
    String failReason;
    int bankruptMonths;
    /** Поправка к налогу: надбавка, пока казна в минусе, или скидка, когда денег с избытком. */
    double emergencyTax;

    // --- События ---
    int epidemicUntil = -1;
    /** Беспорядки длятся до этого месяца; revolution — за ними стоит революция. */
    int riotUntil = -1;
    boolean revolution;
    /** Магистраль: ось (0 — вдоль x, 1 — вдоль y, −1 — нет) и линия, по которой она идёт. */
    int hwAxis = -1;
    int hwLine = -1;
    double mood;
    int lastCollapseLog = -1000;
    int populationMilestone;

    // --- Кэши подсистем (пересчитываются) ---
    @SuppressWarnings("unchecked")
    final List<Building>[] byCat = new List[Category.COUNT];
    float[] load;
    float[] congestion;
    float[] travel;
    double[] od;
    float[] svcMin;
    final double[] capFactor = new double[Category.COUNT];
    int[] popD;
    int[] unempD;
    int[] crimD;
    double[] happyD;
    float[] crime;
    float[] pollution;
    float[] noise;
    boolean networkDirty = true;
    double avgCongestion;
    double avgPollution;
    double avgCrime;
    double avgHappiness;
    boolean foodOk = true;
    double famineDeficit;
    int employed;
    int unemployed;
    int workforce;
    int homeless;
    int students;
    int criminals;
    int jailed;
    double income;
    double expenses;
    double foodBalance;
    double foodImport;

    // --- Статистика месяца ---
    final MetricSample sample = new MetricSample();
    int mBirths;
    int mImmigrants;
    int mEmigrants;
    final int[] mDeaths = new int[5];

    // --- Накопители для фитнеса за эпоху ---
    final FitnessStats stats = new FitnessStats();

    // --- Журнал и отслеживание изменений для клиента ---
    final List<CityEvent> log = new ArrayList<>();
    final List<CityEvent> newEvents = new ArrayList<>();
    boolean trackChanges;
    BitSet changedTiles = new BitSet();
    BitSet changedBuildings = new BitSet();
    final List<Integer> removedBuildings = new ArrayList<>();
    int firstOfTypeMask;
    final BitSet typesSeen = new BitSet();

    City(Catalog catalog, SimSettings settings, CityMap map, Agents agents, int centerX, int centerY,
         int gridX, int gridY, Epoch epoch, long seed, double[] genes) {
        this.catalog = catalog;
        this.settings = settings;
        this.map = map;
        this.agents = agents;
        this.centerX = centerX;
        this.centerY = centerY;
        this.gridX = gridX;
        this.gridY = gridY;
        this.epoch = epoch;
        this.rng = new Rng(seed);
        this.strategy = new Strategy(genes);
        this.districts = new Districts(map);
        this.roads = new RoadNetwork(map);
        this.bslots = new Building[64];
        this.buildings = new ArrayList<>();
        initCaches();
    }

    private void initCaches() {
        for (int c = 0; c < Category.COUNT; c++) {
            byCat[c] = new ArrayList<>();
        }
        int n = map.size();
        int d = districts.count;
        load = new float[n];
        congestion = new float[n];
        travel = new float[d * d];
        Arrays.fill(travel, INF);
        od = new double[d * d];
        svcMin = new float[Category.COUNT * d];
        Arrays.fill(svcMin, INF);
        popD = new int[d];
        unempD = new int[d];
        crimD = new int[d];
        happyD = new double[d];
        crime = new float[d];
        pollution = new float[d];
        noise = new float[d];
    }

    /** Глубокая копия: все особи эпохи стартуют с копии одного и того же города. */
    public City copy() {
        City c = new City(catalog, settings, map.copy(), agents.copy(), centerX, centerY, gridX, gridY, epoch,
                rng.state(), strategy.genes);
        c.bslots = new Building[bslots.length];
        for (Building b : buildings) {
            Building nb = b.copy();
            c.bslots[nb.id] = nb;
            c.buildings.add(nb);
        }
        c.nextBuildingId = nextBuildingId;
        c.tick = tick;
        c.epochStartTick = epochStartTick;
        c.food = food;
        c.materials = materials;
        c.money = money;
        c.knowledgeEpoch = knowledgeEpoch;
        c.knowledgeTotal = knowledgeTotal;
        c.lastKnowledgeRate = lastKnowledgeRate;
        c.holdCounter = holdCounter;
        c.thresholdReached = thresholdReached;
        c.thresholdTick = thresholdTick;
        c.failed = failed;
        c.failReason = failReason;
        c.bankruptMonths = bankruptMonths;
        c.emergencyTax = emergencyTax;
        c.epidemicUntil = epidemicUntil;
        c.riotUntil = riotUntil;
        c.revolution = revolution;
        c.hwAxis = hwAxis;
        c.hwLine = hwLine;
        c.mood = mood;
        c.lastCollapseLog = lastCollapseLog;
        c.populationMilestone = populationMilestone;
        c.typesSeen.or(typesSeen);
        c.log.addAll(log);
        // Пересчёт дорог читает парковки ещё до первого хода копии.
        c.rebuildCategoryLists();
        c.districts.recompute(c.roads);
        copyCaches(this, c);
        return c;
    }

    /** Кэши подсистем, которые читаются до пересчёта в следующем тике: копия ведёт себя как оригинал. */
    static void copyCaches(City from, City to) {
        System.arraycopy(from.load, 0, to.load, 0, from.load.length);
        System.arraycopy(from.congestion, 0, to.congestion, 0, from.congestion.length);
        System.arraycopy(from.travel, 0, to.travel, 0, from.travel.length);
        System.arraycopy(from.od, 0, to.od, 0, from.od.length);
        System.arraycopy(from.svcMin, 0, to.svcMin, 0, from.svcMin.length);
        System.arraycopy(from.capFactor, 0, to.capFactor, 0, from.capFactor.length);
        System.arraycopy(from.popD, 0, to.popD, 0, from.popD.length);
        System.arraycopy(from.unempD, 0, to.unempD, 0, from.unempD.length);
        System.arraycopy(from.crimD, 0, to.crimD, 0, from.crimD.length);
        System.arraycopy(from.happyD, 0, to.happyD, 0, from.happyD.length);
        System.arraycopy(from.crime, 0, to.crime, 0, from.crime.length);
        System.arraycopy(from.pollution, 0, to.pollution, 0, from.pollution.length);
        System.arraycopy(from.noise, 0, to.noise, 0, from.noise.length);
        to.networkDirty = from.networkDirty;
        to.avgCongestion = from.avgCongestion;
        to.avgPollution = from.avgPollution;
        to.avgCrime = from.avgCrime;
        to.avgHappiness = from.avgHappiness;
        to.foodOk = from.foodOk;
        to.famineDeficit = from.famineDeficit;
        to.employed = from.employed;
        to.unemployed = from.unemployed;
        to.workforce = from.workforce;
        to.homeless = from.homeless;
        to.students = from.students;
        to.criminals = from.criminals;
        to.jailed = from.jailed;
        to.income = from.income;
        to.expenses = from.expenses;
        to.foodBalance = from.foodBalance;
        to.foodImport = from.foodImport;
    }

    // ===================================================================== API

    public Catalog catalog() {
        return catalog;
    }

    public SimSettings settings() {
        return settings;
    }

    public CityMap map() {
        return map;
    }

    public Epoch epoch() {
        return epoch;
    }

    public EpochSpec spec() {
        return catalog.epoch(epoch);
    }

    public int tick() {
        return tick;
    }

    public int monthsInEpoch() {
        return tick - epochStartTick;
    }

    public int epochStartTick() {
        return epochStartTick;
    }

    public int population() {
        return agents.alive;
    }

    public List<Building> buildings() {
        return buildings;
    }

    public Building building(int id) {
        return id >= 0 && id < bslots.length ? bslots[id] : null;
    }

    public Agents agents() {
        return agents;
    }

    public Districts districts() {
        return districts;
    }

    public Strategy strategy() {
        return strategy;
    }

    /** Действующая ставка налога: из генома плюс чрезвычайная надбавка. */
    public double taxRate() {
        return strategy.tax + emergencyTax;
    }

    public double food() {
        return food;
    }

    public double materials() {
        return materials;
    }

    public double money() {
        return money;
    }

    public double knowledgeEpoch() {
        return knowledgeEpoch;
    }

    public double knowledgeTotal() {
        return knowledgeTotal;
    }

    public boolean thresholdReached() {
        return thresholdReached;
    }

    public int thresholdTick() {
        return thresholdTick;
    }

    public boolean failed() {
        return failed;
    }

    public String failReason() {
        return failReason;
    }

    public MetricSample lastSample() {
        return sample;
    }

    public FitnessStats stats() {
        return stats;
    }

    public List<CityEvent> log() {
        return log;
    }

    public int centerX() {
        return centerX;
    }

    public int centerY() {
        return centerY;
    }

    public long rngState() {
        return rng.state();
    }

    float[] congestionArray() {
        return congestion;
    }

    /** Меняет геном (стратегию) — например, когда новая особь стартует с общего города эпохи. */
    public void setGenome(double[] genes) {
        strategy = new Strategy(genes);
    }

    /** Перезапускает поток случайных чисел. */
    public void reseed(long seed) {
        rng = new Rng(seed);
    }

    public void setTrackChanges(boolean on) {
        trackChanges = on;
        clearChanges();
    }

    public void clearChanges() {
        changedTiles.clear();
        changedBuildings.clear();
        removedBuildings.clear();
        newEvents.clear();
    }

    public BitSet changedTiles() {
        return changedTiles;
    }

    public BitSet changedBuildings() {
        return changedBuildings;
    }

    public List<Integer> removedBuildings() {
        return removedBuildings;
    }

    public List<CityEvent> newEvents() {
        return newEvents;
    }

    /** Время в пути между кварталами, минут (INF — нет пути). */
    public float travel(int fromDistrict, int toDistrict) {
        if (fromDistrict < 0 || toDistrict < 0) {
            return INF;
        }
        return travel[fromDistrict * districts.count + toDistrict];
    }

    public float congestionAt(int tile) {
        return congestion[tile];
    }

    public float loadAt(int tile) {
        return load[tile];
    }

    public float crimeIn(int d) {
        return crime[d];
    }

    public float pollutionIn(int d) {
        return pollution[d];
    }

    public int populationIn(int d) {
        return popD[d];
    }

    public double happinessIn(int d) {
        return popD[d] == 0 ? 0 : happyD[d] / popD[d];
    }

    public float serviceMinutes(Category c, int d) {
        return svcMin[c.ordinal() * districts.count + d];
    }

    /** Доступность службы в квартале 0..1 с учётом времени доезда и мощности. */
    public double coverage(Category c, int d) {
        if (d < 0) {
            return 0;
        }
        double thr = spec().serviceMinutes(c);
        if (Double.isNaN(thr)) {
            return 0;
        }
        float t = svcMin[c.ordinal() * districts.count + d];
        double byTime;
        if (t <= thr) {
            byTime = 1;
        } else if (t < 2 * thr) {
            byTime = (2 * thr - t) / thr;
        } else {
            return 0;
        }
        return byTime * capFactor[c.ordinal()];
    }

    // ===================================================================== Тик

    /** Один месяц жизни города. */
    public void step() {
        if (failed) {
            return;
        }
        tick++;
        mBirths = 0;
        mImmigrants = 0;
        mEmigrants = 0;
        Arrays.fill(mDeaths, 0);
        boolean trafficDone = false;
        if (networkDirty) {
            roads.rebuild();
            districts.recompute(roads);
            refreshEntrances();
            Traffic.run(this, true);
            trafficDone = true;
        }
        rebuildCategoryLists();
        Events.run(this);
        Demography.run(this);
        Mobility.run(this);
        Transit.distribute(this);
        if (!trafficDone && tick % 2 == 0) {
            Traffic.run(this, false);
        }
        Services.run(this);
        Economy.run(this);
        Planner.run(this);
        Highways.run(this);
        Transit.plan(this);
        rebuildCategoryLists();
        Progress.run(this);
        Metrics.record(this);
    }

    void rebuildCategoryLists() {
        for (List<Building> l : byCat) {
            l.clear();
        }
        for (Building b : buildings) {
            byCat[catalog.type(b.type).category.ordinal()].add(b);
        }
    }

    private void refreshEntrances() {
        for (Building b : buildings) {
            int e = roads.entranceFor(b.x, b.y, b.w, b.h);
            b.entrance = e;
            b.district = e >= 0 ? districts.of(e) : districts.of(b.x, b.y);
        }
        networkDirty = false;
    }

    // ===================================================================== Здания и дороги

    BuildingType type(Building b) {
        return catalog.type(b.type);
    }

    /** Ставит здание (стройка или сразу готовое). Клетки должны быть свободны. */
    Building addBuilding(BuildingType t, int x, int y, boolean instant) {
        int id = nextBuildingId++;
        if (id >= bslots.length) {
            bslots = Arrays.copyOf(bslots, bslots.length * 2);
        }
        Building b = new Building(id, t.index, x, y, t.w, t.h);
        b.state = instant ? Building.ACTIVE : Building.CONSTRUCTING;
        b.stateUntil = tick + (instant ? 0 : t.buildMonths);
        b.builtTick = tick;
        for (int yy = y; yy < y + t.h; yy++) {
            for (int xx = x; xx < x + t.w; xx++) {
                int i = map.idx(xx, yy);
                map.buildingAt[i] = id;
                if (map.terrain[i] == Tiles.FOREST) {
                    map.terrain[i] = Tiles.GRASS;
                }
                markTile(i);
            }
        }
        b.terrainBonus = (float) terrainBonus(t, x, y);
        int e = roads.entranceFor(x, y, t.w, t.h);
        b.entrance = e;
        b.district = e >= 0 ? districts.of(e) : districts.of(x, y);
        bslots[id] = b;
        buildings.add(b);
        byCat[t.category.ordinal()].add(b);
        markBuilding(b);
        return b;
    }

    /** Множитель добычи от ресурсов вокруг участка. */
    double terrainBonus(BuildingType t, int x, int y) {
        if (t.category != Category.FOOD && t.category != Category.INDUSTRY) {
            return 1;
        }
        double bonus = 1;
        for (int yy = y - 2; yy < y + t.h + 2; yy++) {
            for (int xx = x - 2; xx < x + t.w + 2; xx++) {
                if (!map.inside(xx, yy)) {
                    continue;
                }
                int i = map.idx(xx, yy);
                byte ter = map.terrain[i];
                byte res = map.resource[i];
                if (t.category == Category.FOOD) {
                    if (res == Tiles.RES_FERTILE) {
                        bonus += 0.035;
                    }
                    if (ter == Tiles.FOREST && t.epoch == Epoch.PRIMITIVE) {
                        bonus += 0.03;
                    }
                    if (ter == Tiles.WATER) {
                        bonus += 0.01;
                    }
                } else {
                    if (ter == Tiles.FOREST) {
                        bonus += 0.025;
                    }
                    if (res == Tiles.RES_STONE) {
                        bonus += 0.04;
                    }
                    if (res == Tiles.RES_ORE) {
                        bonus += 0.06;
                    }
                }
            }
        }
        return Math.min(1.7, bonus);
    }

    /** Сносит здание (пожар, набег). Жители становятся бездомными, работники — безработными. */
    void removeBuilding(Building b) {
        if (bslots[b.id] != b) {
            return;
        }
        for (int yy = b.y; yy < b.y + b.h; yy++) {
            for (int xx = b.x; xx < b.x + b.w; xx++) {
                int i = map.idx(xx, yy);
                map.buildingAt[i] = -1;
                markTile(i);
            }
        }
        bslots[b.id] = null;
        buildings.remove(b);
        byCat[type(b).category.ordinal()].remove(b);
        Agents a = agents;
        for (int i = 0; i < a.count; i++) {
            if (!a.alive(i)) {
                continue;
            }
            if (a.home[i] == b.id) {
                a.home[i] = -1;
            }
            if (a.job[i] == b.id) {
                a.job[i] = -1;
            }
            if (a.school[i] == b.id) {
                a.school[i] = -1;
                if (a.has(i, Agents.JAILED)) {
                    a.set(i, Agents.JAILED, false);
                }
            }
            if (a.shop[i] == b.id) {
                a.shop[i] = -1;
            }
            if (a.leisure[i] == b.id) {
                a.leisure[i] = -1;
            }
        }
        if (trackChanges) {
            removedBuildings.add(b.id);
        }
    }

    void setRoad(int tile, int level) {
        if (map.road[tile] == 0 && level > 0) {
            networkDirty = true;
            if (map.terrain[tile] == Tiles.FOREST) {
                map.terrain[tile] = Tiles.GRASS;
            }
        }
        map.road[tile] = (byte) level;
        markTile(tile);
    }

    void markTile(int i) {
        if (trackChanges) {
            changedTiles.set(i);
        }
    }

    void markBuilding(Building b) {
        if (trackChanges) {
            changedBuildings.set(b.id);
        }
    }

    // ===================================================================== Жители

    Building home(int agent) {
        return building(agents.home[agent]);
    }

    /** Убирает жителя и освобождает его места в зданиях. */
    void removeAgent(int i, int cause) {
        Agents a = agents;
        if (!a.alive(i)) {
            return;
        }
        Building h = building(a.home[i]);
        if (h != null) {
            h.residents--;
        }
        Building j = building(a.job[i]);
        if (j != null) {
            j.workers--;
        }
        Building s = building(a.school[i]);
        if (s != null) {
            s.users--;
        }
        a.remove(i);
        if (cause == CAUSE_EMIGRATION) {
            mEmigrants++;
        } else {
            mDeaths[cause]++;
        }
    }

    // ===================================================================== Журнал

    void event(String type, String text, int x, int y, int severity) {
        CityEvent e = new CityEvent(tick, type, CityEvent.date(tick) + " — " + text, x, y, severity);
        log.add(e);
        if (log.size() > 400) {
            log.remove(0);
        }
        if (trackChanges) {
            newEvents.add(e);
        }
    }

    // ===================================================================== Эпохи

    /**
     * Переход в следующую эпоху: открываются новые здания, существующие постепенно
     * улучшаются в случайный месяц окна апгрейда, дороги — тоже.
     */
    public void advanceEpoch(Epoch next) {
        EpochSpec prev = spec();
        epoch = next;
        EpochSpec s = spec();
        epochStartTick = tick;
        knowledgeEpoch = 0;
        holdCounter = 0;
        thresholdReached = false;
        thresholdTick = -1;
        bankruptMonths = 0;
        if (s.money && !prev.money) {
            money += s.moneyGrant + population() * 1.5;
        }
        int window = settings.upgradeWindow();
        double eager = strategy.upgradeEagerness;
        int span = Math.max(1, (int) Math.round(window * (1.25 - 0.75 * eager)));
        for (Building b : buildings) {
            BuildingType t = type(b);
            if (t.upgradeIndex() >= 0) {
                int delay = t.category == Category.ADMIN ? rng.nextInt(Math.max(1, span / 4)) : rng.nextInt(span);
                b.upgradeAt = tick + 1 + delay;
            }
        }
        int level = next.roadLevel();
        for (int i = 0; i < map.size(); i++) {
            if (map.road[i] > 0 && map.road[i] < level) {
                double busy = Math.min(1, congestion[i]);
                map.roadUpgradeAt[i] = tick + 1 + (int) (rng.nextInt(span) * (1 - 0.6 * busy));
            }
        }
        typesSeen.clear();
        stats.reset(this);
        event("epoch", "город вступил в эпоху «" + s.title + "»", centerX, centerY, 2);
    }

    /** Сбрасывает накопители фитнеса (начало оценки особи). */
    public void resetStats() {
        stats.reset(this);
    }
}
