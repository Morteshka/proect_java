package ru.citysim.simulation;

import ru.citysim.model.Category;
import ru.citysim.model.world.CityMap;
import ru.citysim.model.world.Tiles;

/**
 * Логичное деление города на зоны. Вокруг центра — смешанное ядро; дальше карта делится
 * на 8 секторов. Промзона — в секторе, где больше руды и камня; сельхозугодья — там, где
 * больше плодородной почвы и как можно дальше от промзоны (чистое место); остальное — жилые районы.
 * Зоны выводятся только из неизменных данных карты, поэтому одинаковы при копировании и загрузке.
 */
final class Zones {

    static final int CORE = 0;
    static final int INDUSTRIAL = 1;
    static final int FARM = 2;
    static final int RESIDENTIAL = 3;
    static final int INDUSTRIAL_EDGE = 4;
    static final String[] NAMES = {"центр", "промзона", "сельхозугодья", "жилой район", "край промзоны"};

    private static final int SECTORS = 8;

    private Zones() { }

    static int blockLayout(City c) {
        ensure(c);
        return Math.floorMod(c.zoneFarm + 2 * c.zoneIndustry + c.centerX - c.centerY, 3);
    }

    static int of(City c, int x, int y) {
        ensure(c);
        double dx = x - c.centerX;
        double dy = y - c.centerY;
        double r = Math.sqrt(dx * dx + dy * dy);
        if (r < coreRadius(c)) {
            return CORE;
        }
        int s = sector(dx, dy);
        int di = circ(s, c.zoneIndustry);
        int df = circ(s, c.zoneFarm);
        if (di == 0) {
            return INDUSTRIAL;
        }
        if (df <= 1) {
            return FARM;
        }
        if (di == 1) {
            return INDUSTRIAL_EDGE;
        }
        return RESIDENTIAL;
    }

    private static double coreRadius(City c) {
        // Ядро растёт вместе с городом
        return 4 + Math.sqrt(Math.max(0, c.population())) * 0.06;
    }

    /** Жёсткие запреты с индустриальной эпохи: заводы — только в промзоне, поля — не в промзоне и не в центре. */
    static boolean forbidden(City c, Category cat, int x, int y) {
        if (c.epoch.ordinal() < ru.citysim.model.Epoch.INDUSTRIAL.ordinal()) {
            return false;
        }
        if (cat == Category.INDUSTRY) {
            int z = of(c, x, y);
            return z != INDUSTRIAL && z != INDUSTRIAL_EDGE;
        }
        if (cat == Category.FOOD) {
            int z = of(c, x, y);
            return z == INDUSTRIAL || z == INDUSTRIAL_EDGE || z == CORE;
        }
        return false;
    }

    /** Насколько категория хочет стоять в зоне (+ хорошо, − плохо). */
    static double affinity(Category cat, int zone, double industryDistance) {
        double[] a = switch (cat) {
            //                      центр  пром  ферма  жильё  крайПром
            case INDUSTRY -> new double[] {-1.6, 1.6, -2.8, -1.2, 0.7};
            case FOOD -> new double[] {-1.4, -2.4, 1.8, 0.0, -1.0};
            case HOUSING -> new double[] {0.3, -1.6, -0.8, 0.5, -0.6};
            case COMMERCE, FINANCE, ADMIN -> new double[] {0.9, -1.0, -1.1, 0.2, -0.3};
            case SANITATION -> new double[] {-0.9, 1.0, -1.0, -0.3, 0.7};
            case PARKING -> new double[] {0.6, 0.0, -1.0, 0.2, 0.0};
            case MILITARY, PRISON -> new double[] {-0.7, 0.2, -0.5, 0.0, 0.2};
            default -> new double[] {0.1, -0.7, -0.7, 0.2, -0.3};
        };
        double v = a[zone];
        if (cat == Category.INDUSTRY || cat == Category.HOUSING) {
            v *= 0.6 + 0.8 * industryDistance;
        }
        return v;
    }

    private static int sector(double dx, double dy) {
        double ang = Math.atan2(dy, dx);
        int s = (int) Math.floor((ang + Math.PI) / (2 * Math.PI) * SECTORS);
        return Math.floorMod(s, SECTORS);
    }

    private static int circ(int a, int b) {
        int d = Math.abs(a - b) % SECTORS;
        return Math.min(d, SECTORS - d);
    }

    private static void ensure(City c) {
        if (c.zoneIndustry >= 0) {
            return;
        }
        CityMap map = c.map;
        double[] ind = new double[SECTORS];
        double[] farm = new double[SECTORS];
        int[] cnt = new int[SECTORS];
        double rad = Math.min(map.w, map.h) * 0.45;
        for (int y = 0; y < map.h; y++) {
            for (int x = 0; x < map.w; x++) {
                double dx = x - c.centerX;
                double dy = y - c.centerY;
                double r = Math.sqrt(dx * dx + dy * dy);
                if (r < 3 || r > rad) {
                    continue;
                }
                int i = map.idx(x, y);
                int s = sector(dx, dy);
                cnt[s]++;
                byte res = map.resource[i];
                byte ter = map.terrain[i];
                if (ter == Tiles.WATER) {
                    continue;
                }
                ind[s] += res == Tiles.RES_ORE ? 3 : res == Tiles.RES_STONE ? 1 : 0;
                if (ter == Tiles.HILL) {
                    ind[s] += 0.5;
                }
                if (res == Tiles.RES_FERTILE) {
                    farm[s] += 2;
                    ind[s] -= 1;
                } else if (ter != Tiles.HILL) {
                    farm[s] += 0.3;
                }
            }
        }
        int bi = 0;
        for (int s = 0; s < SECTORS; s++) {
            ind[s] /= Math.max(1, cnt[s]);
            farm[s] /= Math.max(1, cnt[s]);
            if (ind[s] > ind[bi]) {
                bi = s;
            }
        }
        int bf = -1;
        double best = -1e9;
        for (int s = 0; s < SECTORS; s++) {
            int d = circ(s, bi);
            if (d < 3) {
                continue; // сельхозугодья — не рядом с промзоной
            }
            double sc = farm[s] + 0.08 * d;
            if (sc > best) {
                best = sc;
                bf = s;
            }
        }
        c.zoneIndustry = bi;
        c.zoneFarm = bf < 0 ? (bi + 4) % SECTORS : bf;
    }
}
