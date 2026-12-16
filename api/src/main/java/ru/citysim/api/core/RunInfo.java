package ru.citysim.api.core;

/** Запись о запуске в хранилище. */
public record RunInfo(long id, String name, RunConfig config, RunStatus status, int epoch, long createdAt,
                      long updatedAt, String message) {

    public boolean active() {
        return status.active();
    }
}
