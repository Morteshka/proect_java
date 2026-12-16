package ru.citysim.model.world;

import java.util.Arrays;

/**
 * Дорожный граф. Узлы — клетки дорог, рёбра — соседство по четырём сторонам.
 * Дейкстра с массивами без объектов: одна прогонка на несколько тысяч узлов занимает доли миллисекунды.
 */
public final class RoadNetwork {
    public static final float INF = Float.MAX_VALUE / 4;

    private final CityMap map;
    /** Число узлов. */
    public int n;
    public int[] nodeOfTile;
    public int[] tileOfNode = new int[0];
    /** Соседи: nb[4*node + k], -1 если нет. */
    public int[] nb = new int[0];

    public float[] dist = new float[0];
    public int[] pred = new int[0];
    /** Порядок, в котором узлы были «закрыты» (по возрастанию расстояния). */
    public int[] order = new int[0];
    public int orderLen;

    private float[] heapKey = new float[16];
    private int[] heapVal = new int[16];
    private int heapSize;

    public RoadNetwork(CityMap map) {
        this.map = map;
        this.nodeOfTile = new int[map.size()];
        rebuild();
    }

    public void rebuild() {
        Arrays.fill(nodeOfTile, -1);
        int count = 0;
        for (int i = 0; i < map.size(); i++) {
            if (map.road[i] > 0) {
                count++;
            }
        }
        n = count;
        tileOfNode = new int[n];
        int k = 0;
        for (int i = 0; i < map.size(); i++) {
            if (map.road[i] > 0) {
                nodeOfTile[i] = k;
                tileOfNode[k++] = i;
            }
        }
        nb = new int[n * 4];
        for (int v = 0; v < n; v++) {
            int t = tileOfNode[v];
            int x = map.x(t);
            int y = map.y(t);
            for (int d = 0; d < 4; d++) {
                int xx = x + Tiles.DX[d];
                int yy = y + Tiles.DY[d];
                int o = map.inside(xx, yy) ? nodeOfTile[map.idx(xx, yy)] : -1;
                // Магистраль связана с улицами только на развязках
                if (o >= 0 && (!Tiles.connects(map.roadKind[t], d)
                        || !Tiles.connects(map.roadKind[tileOfNode[o]], (d + 2) & 3))) {
                    o = -1;
                }
                nb[v * 4 + d] = o;
            }
        }
        dist = new float[n];
        pred = new int[n];
        order = new int[n];
        if (heapKey.length < n * 4 + 4) {
            heapKey = new float[n * 4 + 4];
            heapVal = new int[n * 4 + 4];
        }
    }

    /**
     * Кратчайшие времена от узла src. cost[v] — время проезда узла v (минуты);
     * ребро u→v стоит (cost[u] + cost[v]) / 2.
     */
    public void dijkstra(int src, float[] cost) {
        Arrays.fill(dist, INF);
        Arrays.fill(pred, -1);
        orderLen = 0;
        heapSize = 0;
        if (src < 0 || src >= n) {
            return;
        }
        dist[src] = 0;
        push(0, src);
        while (heapSize > 0) {
            float d = heapKey[0];
            int u = pop();
            if (d > dist[u]) {
                continue;
            }
            order[orderLen++] = u;
            float cu = cost[u];
            int base = u * 4;
            for (int k = 0; k < 4; k++) {
                int v = nb[base + k];
                if (v < 0) {
                    continue;
                }
                float nd = d + (cu + cost[v]) * 0.5f;
                if (nd < dist[v]) {
                    dist[v] = nd;
                    pred[v] = u;
                    push(nd, v);
                }
            }
        }
    }

    private void push(float key, int val) {
        if (heapSize == heapKey.length) {
            heapKey = Arrays.copyOf(heapKey, heapSize * 2);
            heapVal = Arrays.copyOf(heapVal, heapSize * 2);
        }
        int i = heapSize++;
        while (i > 0) {
            int p = (i - 1) >> 1;
            if (heapKey[p] <= key) {
                break;
            }
            heapKey[i] = heapKey[p];
            heapVal[i] = heapVal[p];
            i = p;
        }
        heapKey[i] = key;
        heapVal[i] = val;
    }

    private int pop() {
        int top = heapVal[0];
        heapSize--;
        if (heapSize > 0) {
            float key = heapKey[heapSize];
            int val = heapVal[heapSize];
            int i = 0;
            while (true) {
                int l = 2 * i + 1;
                if (l >= heapSize) {
                    break;
                }
                int r = l + 1;
                int c = (r < heapSize && heapKey[r] < heapKey[l]) ? r : l;
                if (heapKey[c] >= key) {
                    break;
                }
                heapKey[i] = heapKey[c];
                heapVal[i] = heapVal[c];
                i = c;
            }
            heapKey[i] = key;
            heapVal[i] = val;
        }
        return top;
    }

    /** Узел дороги, соседний с прямоугольником (вход в здание), или -1. */
    public int entranceFor(int x, int y, int w, int h) {
        int best = -1;
        for (int xx = x; xx < x + w; xx++) {
            best = pick(best, xx, y + h);
            best = pick(best, xx, y - 1);
        }
        for (int yy = y; yy < y + h; yy++) {
            best = pick(best, x + w, yy);
            best = pick(best, x - 1, yy);
        }
        return best;
    }

    private int pick(int best, int x, int y) {
        if (best >= 0 || !map.inside(x, y)) {
            return best;
        }
        int t = map.idx(x, y);
        // С магистрали к зданию не подъехать
        return map.road[t] > 0 && !Tiles.highway(map.roadKind[t]) ? t : best;
    }
}
