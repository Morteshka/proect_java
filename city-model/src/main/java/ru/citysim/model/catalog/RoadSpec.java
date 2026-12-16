package ru.citysim.model.catalog;

/** Параметры уровня дороги: время проезда клетки, пропускная способность, стоимость. */
public final class RoadSpec {
    public final int level;
    public final String name;
    public final String transport;
    /** Минут на клетку без загрузки (t0 в формуле BPR). */
    public final double minutesPerTile;
    /** Поездок в месяц через клетку до начала пробки (c в формуле BPR). */
    public final double capacity;
    public final double costMaterials;
    public final double costMoney;
    public final double upkeep;

    public RoadSpec(int level, String name, String transport, double minutesPerTile, double capacity,
                    double costMaterials, double costMoney, double upkeep) {
        this.level = level;
        this.name = name;
        this.transport = transport;
        this.minutesPerTile = minutesPerTile;
        this.capacity = capacity;
        this.costMaterials = costMaterials;
        this.costMoney = costMoney;
        this.upkeep = upkeep;
    }
}
