package ru.citysim.model.world;

/** Коды поверхности и ресурсов клетки. */
public final class Tiles {
    private Tiles() { }

    public static final byte GRASS = 0;
    public static final byte WATER = 1;
    public static final byte FOREST = 2;
    public static final byte HILL = 3;

    public static final byte RES_NONE = 0;
    public static final byte RES_FERTILE = 1;
    public static final byte RES_STONE = 2;
    public static final byte RES_ORE = 3;

    public static final String[] TERRAIN_NAMES = {"Луг", "Вода", "Лес", "Холм"};
    public static final String[] RESOURCE_NAMES = {"—", "Плодородная почва", "Камень", "Руда"};

    // Вид дорожной клетки (CityMap.roadKind)
    public static final byte RK_STREET = 0;
    /** Магистраль вдоль оси x: съездов в стороны нет. */
    public static final byte RK_HIGHWAY_X = 1;
    /** Магистраль вдоль оси y. */
    public static final byte RK_HIGHWAY_Y = 2;
    /** Развязка на магистрали вдоль x: съезды на поперечную улицу. */
    public static final byte RK_EXIT_X = 3;
    public static final byte RK_EXIT_Y = 4;
    /** Кольцевой перекрёсток. */
    public static final byte RK_ROUNDABOUT = 5;
    /** Дублёр между соседними съездами. */
    public static final byte RK_RAMP = 6;

    public static boolean highway(byte kind) {
        return kind >= RK_HIGHWAY_X && kind <= RK_EXIT_Y;
    }

    /** Ведёт ли клетка такого вида в сторону dir (0 +x, 1 +y, 2 −x, 3 −y). */
    public static boolean connects(byte kind, int dir) {
        if (kind == RK_HIGHWAY_X) {
            return (dir & 1) == 0;
        }
        if (kind == RK_HIGHWAY_Y) {
            return (dir & 1) == 1;
        }
        return true;
    }

    /** Смещения четырёх соседей: +x, +y, −x, −y. */
    public static final int[] DX = {1, 0, -1, 0};
    public static final int[] DY = {0, 1, 0, -1};
}
