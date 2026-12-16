package ru.citysim.api.core;

/**
 * Запись журнала в хранилище.
 *
 * @param source city — событие города (из истории чемпионов), evolution — событие эволюции
 */
public record StoredEvent(int tick, int epoch, String type, String text, int x, int y, int severity, String source) { }
