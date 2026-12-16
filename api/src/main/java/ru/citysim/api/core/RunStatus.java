package ru.citysim.api.core;

/** Состояние запуска. */
public enum RunStatus {
    CREATED("Создан"),
    RUNNING("Эволюция идёт"),
    PAUSED("Пауза"),
    LIVING("Город живёт своей жизнью"),
    STOPPED("Остановлен"),
    FAILED("Эволюция не нашла стратегию"),
    INTERRUPTED("Прерван перезапуском сервера");

    public final String title;

    RunStatus(String title) {
        this.title = title;
    }

    public boolean active() {
        return this == RUNNING || this == PAUSED || this == LIVING;
    }
}
