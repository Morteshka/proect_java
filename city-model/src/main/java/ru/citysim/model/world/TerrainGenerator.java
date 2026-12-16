package ru.citysim.model.world;

import ru.citysim.model.Rng;

/**
 * Рельеф по seed: шум для высот и влажности, озёра, река, холмы, леса, ресурсы.
 * Возвращает точку старта — участок суши у середины карты.
 */
public final class TerrainGenerator {

    private TerrainGenerator() { }

    public record Start(int x, int y) { }

    public static Start generate(CityMap map, long seed) {
        Rng rng = new Rng(Rng.mix(seed, 0x7E44A1L));
        int w = map.w;
        int h = map.h;
        double scale = Math.max(w, h) / 3.2;
        long sh = rng.nextLong();
        long sm = rng.nextLong();
        long sf = rng.nextLong();
        long so = rng.nextLong();
        double[] height = new double[w * h];
        double[] moist = new double[w * h];
        double[] forest = new double[w * h];
        double[] ore = new double[w * h];
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                int i = map.idx(x, y);
                height[i] = fbm(sh, x / scale, y / scale, 4);
                moist[i] = fbm(sm, x / (scale * 0.8), y / (scale * 0.8), 3);
                forest[i] = fbm(sf, x / (scale * 0.45), y / (scale * 0.45), 3);
                ore[i] = fbm(so, x / (scale * 0.3), y / (scale * 0.3), 2);
            }
        }
        double waterLevel = quantile(height, 0.09);
        double hillLevel = quantile(height, 0.88);
        double forestLevel = quantile(forest, 0.66);
        for (int i = 0; i < w * h; i++) {
            if (height[i] < waterLevel) {
                map.terrain[i] = Tiles.WATER;
            } else if (height[i] > hillLevel) {
                map.terrain[i] = Tiles.HILL;
            } else if (forest[i] > forestLevel) {
                map.terrain[i] = Tiles.FOREST;
            } else {
                map.terrain[i] = Tiles.GRASS;
            }
        }
        carveRiver(map, rng);

        Start start = findStart(map);
        // Площадка под стоянку: убираем воду и лес в радиусе 3.
        for (int y = start.y - 3; y <= start.y + 4; y++) {
            for (int x = start.x - 3; x <= start.x + 4; x++) {
                if (map.inside(x, y)) {
                    map.terrain[map.idx(x, y)] = Tiles.GRASS;
                }
            }
        }
        // Ресурсы.
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                int i = map.idx(x, y);
                byte t = map.terrain[i];
                if (t == Tiles.HILL) {
                    map.resource[i] = ore[i] > 0.62 ? Tiles.RES_ORE : (rng.chance(0.45) ? Tiles.RES_STONE : Tiles.RES_NONE);
                } else if (t == Tiles.GRASS) {
                    boolean nearWater = nearWater(map, x, y, 3);
                    if (moist[i] > 0.58 || (nearWater && moist[i] > 0.42)) {
                        map.resource[i] = Tiles.RES_FERTILE;
                    }
                }
            }
        }
        return start;
    }

    private static boolean nearWater(CityMap map, int x, int y, int r) {
        for (int yy = y - r; yy <= y + r; yy++) {
            for (int xx = x - r; xx <= x + r; xx++) {
                if (map.inside(xx, yy) && map.terrain[map.idx(xx, yy)] == Tiles.WATER) {
                    return true;
                }
            }
        }
        return false;
    }

    private static void carveRiver(CityMap map, Rng rng) {
        if (!rng.chance(0.7)) {
            return;
        }
        boolean vertical = rng.chance(0.5);
        int len = vertical ? map.h : map.w;
        int across = vertical ? map.w : map.h;
        // Река проходит в стороне от центра: на 20–35% от края.
        double side = rng.chance(0.5) ? 0.2 + rng.nextDouble() * 0.15 : 0.65 + rng.nextDouble() * 0.15;
        double pos = across * side;
        double drift = 0;
        int width = rng.chance(0.5) ? 2 : 1;
        for (int t = 0; t < len; t++) {
            drift += rng.gaussian() * 0.25;
            drift = Math.max(-0.8, Math.min(0.8, drift));
            pos += drift;
            pos = Math.max(2, Math.min(across - 3, pos));
            for (int k = 0; k < width; k++) {
                int a = (int) pos + k;
                int x = vertical ? a : t;
                int y = vertical ? t : a;
                if (map.inside(x, y)) {
                    map.terrain[map.idx(x, y)] = Tiles.WATER;
                }
            }
        }
    }

    private static Start findStart(CityMap map) {
        int cx = map.w / 2;
        int cy = map.h / 2;
        int bestScore = Integer.MIN_VALUE;
        Start best = new Start(cx, cy);
        int r = Math.max(4, Math.min(map.w, map.h) / 5);
        for (int y = cy - r; y <= cy + r; y++) {
            for (int x = cx - r; x <= cx + r; x++) {
                if (x < 4 || y < 4 || x > map.w - 6 || y > map.h - 6) {
                    continue;
                }
                int land = 0;
                for (int yy = y - 4; yy <= y + 5; yy++) {
                    for (int xx = x - 4; xx <= x + 5; xx++) {
                        if (map.inside(xx, yy) && map.terrain[map.idx(xx, yy)] != Tiles.WATER) {
                            land++;
                        }
                    }
                }
                int score = land * 4 - (Math.abs(x - cx) + Math.abs(y - cy));
                if (score > bestScore) {
                    bestScore = score;
                    best = new Start(x, y);
                }
            }
        }
        return best;
    }

    private static double quantile(double[] values, double q) {
        double[] s = values.clone();
        java.util.Arrays.sort(s);
        return s[(int) Math.min(s.length - 1, Math.max(0, q * s.length))];
    }

    private static double fbm(long seed, double x, double y, int octaves) {
        double sum = 0;
        double amp = 1;
        double norm = 0;
        double f = 1;
        for (int o = 0; o < octaves; o++) {
            sum += amp * valueNoise(seed + o * 1013L, x * f, y * f);
            norm += amp;
            amp *= 0.5;
            f *= 2;
        }
        return sum / norm;
    }

    private static double valueNoise(long seed, double x, double y) {
        int x0 = (int) Math.floor(x);
        int y0 = (int) Math.floor(y);
        double fx = x - x0;
        double fy = y - y0;
        double sx = fx * fx * (3 - 2 * fx);
        double sy = fy * fy * (3 - 2 * fy);
        double a = lattice(seed, x0, y0);
        double b = lattice(seed, x0 + 1, y0);
        double c = lattice(seed, x0, y0 + 1);
        double d = lattice(seed, x0 + 1, y0 + 1);
        return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
    }

    private static double lattice(long seed, int x, int y) {
        long hsh = Rng.mix(seed, x * 73856093L ^ y * 19349663L);
        return (hsh >>> 11) * 0x1.0p-53;
    }
}
