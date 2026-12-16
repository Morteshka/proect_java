package ru.citysim.simulation;

/**
 * Запись журнала: «год 5, март — построена Лечебница».
 *
 * @param severity 0 — обычное, 1 — важное, 2 — беда
 */
public record CityEvent(int tick, String type, String text, int x, int y, int severity) {

    private static final String[] MONTHS = {"январь", "февраль", "март", "апрель", "май", "июнь", "июль",
        "август", "сентябрь", "октябрь", "ноябрь", "декабрь"};

    /** Человекочитаемая дата: «год 5, март». Тик 0 — январь первого года. */
    public static String date(int tick) {
        return "год " + (tick / 12 + 1) + ", " + MONTHS[Math.floorMod(tick, 12)];
    }
}
