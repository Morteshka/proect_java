package ru.citysim.evolution;

/** Способ скрещивания. */
public enum CrossoverType {
    ONE_POINT("Одноточечное"),
    UNIFORM("Равномерное");

    public final String title;

    CrossoverType(String title) {
        this.title = title;
    }
}
