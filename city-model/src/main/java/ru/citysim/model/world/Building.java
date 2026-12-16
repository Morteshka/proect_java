package ru.citysim.model.world;

/** Экземпляр здания на карте. */
public final class Building {
    public static final int CONSTRUCTING = 0;
    public static final int ACTIVE = 1;
    public static final int UPGRADING = 2;

    public final int id;
    /** Индекс типа в каталоге. */
    public int type;
    public final int x;
    public final int y;
    public final int w;
    public final int h;
    public int state;
    /** Месяц окончания стройки или апгрейда. */
    public int stateUntil;
    /** Месяц запланированного апгрейда или -1. */
    public int upgradeAt = -1;
    /** Индекс клетки-дороги у входа или -1. */
    public int entrance = -1;
    /** Район (по клетке входа). */
    public int district = -1;
    public int residents;
    public int workers;
    /** Ученики, пациенты, заключённые — в зависимости от категории. */
    public int users;
    public int builtTick;
    /** Множитель добычи от ресурсов вокруг (лес, плодородная земля, камень). */
    public float terrainBonus = 1f;

    public Building(int id, int type, int x, int y, int w, int h) {
        this.id = id;
        this.type = type;
        this.x = x;
        this.y = y;
        this.w = w;
        this.h = h;
    }

    public Building copy() {
        Building b = new Building(id, type, x, y, w, h);
        b.state = state;
        b.stateUntil = stateUntil;
        b.upgradeAt = upgradeAt;
        b.entrance = entrance;
        b.district = district;
        b.residents = residents;
        b.workers = workers;
        b.users = users;
        b.builtTick = builtTick;
        b.terrainBonus = terrainBonus;
        return b;
    }

    public boolean active() {
        return state == ACTIVE;
    }

    /** Работает ли здание (стройка не работает, апгрейд — работает). */
    public boolean operating() {
        return state != CONSTRUCTING;
    }

    public int centerX() {
        return x + w / 2;
    }

    public int centerY() {
        return y + h / 2;
    }
}
