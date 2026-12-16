package ru.citysim.model;

/** Тип дороги; скорость и пропускная способность задаются каталогом, а не кодом. */
public enum RoadType {
    TRAIL, PAVED, ASPHALT, MULTILANE, MODERN;

    /** Уровень дороги в сетке карты (0 — дороги нет). */
    public int level() {
        return ordinal() + 1;
    }
}
