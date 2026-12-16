package ru.citysim.model.world;

import java.util.Arrays;

/**
 * Кварталы 8×8 клеток. Время в пути считается между представительными клетками дорог кварталов,
 * а не между каждой парой зданий: так хватает одной Дейкстры на квартал.
 */
public final class Districts {
    public static final int SIZE = 8;

    public final int dw;
    public final int dh;
    public final int count;
    private final CityMap map;
    /** Узел дороги, представляющий квартал, или -1. */
    public final int[] rep;

    public Districts(CityMap map) {
        this.map = map;
        dw = (map.w + SIZE - 1) / SIZE;
        dh = (map.h + SIZE - 1) / SIZE;
        count = dw * dh;
        rep = new int[count];
        Arrays.fill(rep, -1);
    }

    public int of(int tile) {
        return (map.y(tile) / SIZE) * dw + map.x(tile) / SIZE;
    }

    public int of(int x, int y) {
        return (y / SIZE) * dw + x / SIZE;
    }

    public int centerX(int d) {
        return Math.min(map.w - 1, (d % dw) * SIZE + SIZE / 2);
    }

    public int centerY(int d) {
        return Math.min(map.h - 1, (d / dw) * SIZE + SIZE / 2);
    }

    /** Выбирает для каждого квартала ближайшую к его центру клетку дороги. */
    public void recompute(RoadNetwork roads) {
        Arrays.fill(rep, -1);
        int[] best = new int[count];
        Arrays.fill(best, Integer.MAX_VALUE);
        for (int v = 0; v < roads.n; v++) {
            int t = roads.tileOfNode[v];
            int d = of(t);
            int dist = Math.abs(map.x(t) - centerX(d)) + Math.abs(map.y(t) - centerY(d))
                    + (Tiles.highway(map.roadKind[t]) ? 1000 : 0);
            if (dist < best[d]) {
                best[d] = dist;
                rep[d] = v;
            }
        }
    }
}
