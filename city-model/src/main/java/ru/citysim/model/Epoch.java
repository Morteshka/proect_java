package ru.citysim.model;

/** Эпохи развития города. Порядок значений = порядок прохождения. */
public enum Epoch {
    PRIMITIVE("Первобытная", RoadType.TRAIL, TransportType.WALKING),
    MEDIEVAL("Средние века", RoadType.PAVED, TransportType.CART),
    INDUSTRIAL("Индустриальная", RoadType.ASPHALT, TransportType.EARLY_CAR),
    POST_INDUSTRIAL("Постиндустриальная", RoadType.MULTILANE, TransportType.CAR_1980S),
    MODERN("Современная", RoadType.MODERN, TransportType.MODERN_CAR);

    private final String title;
    private final RoadType roadType;
    private final TransportType transportType;

    Epoch(String title, RoadType roadType, TransportType transportType) {
        this.title = title;
        this.roadType = roadType;
        this.transportType = transportType;
    }

    public String title() {
        return title;
    }

    public RoadType roadType() {
        return roadType;
    }

    /** Уровень дороги эпохи: 1 — тропа … 5 — современная. */
    public int roadLevel() {
        return roadType.level();
    }

    public TransportType transportType() {
        return transportType;
    }

    public boolean isLast() {
        return ordinal() == values().length - 1;
    }

    /** Следующая эпоха или null, если эпоха последняя. */
    public Epoch next() {
        Epoch[] all = values();
        return ordinal() + 1 < all.length ? all[ordinal() + 1] : null;
    }

    public static Epoch of(int index) {
        return values()[index];
    }
}
