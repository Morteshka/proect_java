package ru.citysim.model;

/** Категории зданий. Каждая категория — цепочка апгрейда через эпохи. */
public enum Category {
    ADMIN("Центр города", false),
    HOUSING("Жильё", false),
    FOOD("Еда", false),
    INDUSTRY("Производство", false),
    COMMERCE("Торговля", true),
    FINANCE("Финансы", true),
    HEALTH("Медицина", true),
    POLICE("Порядок", true),
    FIRE("Спасение (МЧС)", true),
    MILITARY("Армия", true),
    PRISON("Тюрьма", false),
    EDUCATION("Образование", true),
    LEISURE("Досуг", true),
    SANITATION("Вывоз мусора", true),
    PARKING("Парковки", false),
    BUS("Автобусные депо", false),
    RAIL("Железная дорога", false),
    AIRPORT("Аэропорт", false);

    private final String title;
    private final boolean service;

    Category(String title, boolean service) {
        this.title = title;
        this.service = service;
    }

    public String title() {
        return title;
    }

    /** Есть ли у категории зона обслуживания по времени доезда. */
    public boolean isService() {
        return service;
    }

    public static final int COUNT = values().length;
}
