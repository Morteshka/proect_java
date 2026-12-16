package ru.citysim.evolution;

/** Способ отбора родителей. */
public enum Selection {
    TOURNAMENT("Турнирная"),
    ROULETTE("Рулетка");

    public final String title;

    Selection(String title) {
        this.title = title;
    }
}
