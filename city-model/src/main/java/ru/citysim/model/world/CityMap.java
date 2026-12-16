package ru.citysim.model.world;

/**
 * Сетка N×M. Каждая клетка хранит поверхность, ресурс, уровень дороги (0 — нет)
 * и id здания (-1 — пусто). Всё в плоских массивах: быстро копируется и сериализуется.
 */
public final class CityMap {
    public static final int MIN_SIZE = 16;
    public static final int MAX_SIZE = 150;

    public final int w;
    public final int h;
    public final byte[] terrain;
    public final byte[] resource;
    public final byte[] road;
    public final int[] buildingAt;
    /** Вид дороги: улица, магистраль, развязка, кольцо ({@link Tiles#RK_STREET} …). */
    public final byte[] roadKind;
    /** Одна сквозная железнодорожная линия. -1 до постройки, 0 вдоль X, 1 вдоль Y. */
    public int railAxis = -1;
    public int railLine = -1;
    /** Месяц, когда клетка дороги будет улучшена до уровня эпохи, или -1. */
    public final int[] roadUpgradeAt;

    public CityMap(int w, int h) {
        if (w < MIN_SIZE || h < MIN_SIZE || w > MAX_SIZE || h > MAX_SIZE) {
            throw new IllegalArgumentException("Размер карты должен быть от " + MIN_SIZE + " до " + MAX_SIZE);
        }
        this.w = w;
        this.h = h;
        int n = w * h;
        terrain = new byte[n];
        resource = new byte[n];
        road = new byte[n];
        buildingAt = new int[n];
        roadKind = new byte[n];
        roadUpgradeAt = new int[n];
        java.util.Arrays.fill(buildingAt, -1);
        java.util.Arrays.fill(roadUpgradeAt, -1);
    }

    private CityMap(CityMap o) {
        w = o.w;
        h = o.h;
        terrain = o.terrain.clone();
        resource = o.resource.clone();
        road = o.road.clone();
        buildingAt = o.buildingAt.clone();
        roadKind = o.roadKind.clone();
        railAxis = o.railAxis;
        railLine = o.railLine;
        roadUpgradeAt = o.roadUpgradeAt.clone();
    }

    public CityMap copy() {
        return new CityMap(this);
    }

    public int size() {
        return w * h;
    }

    public int idx(int x, int y) {
        return y * w + x;
    }

    public int x(int idx) {
        return idx % w;
    }

    public int y(int idx) {
        return idx / w;
    }

    public boolean inside(int x, int y) {
        return x >= 0 && y >= 0 && x < w && y < h;
    }

    /** Можно ли строить здание на клетке (суша, нет дороги и здания). */
    public boolean buildable(int i) {
        return terrain[i] != Tiles.WATER && road[i] == 0 && buildingAt[i] < 0 && !railAt(i);
    }

    public boolean railAt(int i) {
        return railAxis == 0 ? y(i) == railLine : railAxis == 1 && x(i) == railLine;
    }

    /** Можно ли проложить дорогу (вода — только мостом). */
    public boolean roadable(int i, boolean bridges) {
        return buildingAt[i] < 0 && road[i] == 0 && (terrain[i] != Tiles.WATER || bridges);
    }

    /** Свободен ли прямоугольник под здание. */
    public boolean rectBuildable(int x, int y, int rw, int rh) {
        if (x < 0 || y < 0 || x + rw > w || y + rh > h) {
            return false;
        }
        for (int yy = y; yy < y + rh; yy++) {
            for (int xx = x; xx < x + rw; xx++) {
                if (!buildable(idx(xx, yy))) {
                    return false;
                }
            }
        }
        return true;
    }
}
