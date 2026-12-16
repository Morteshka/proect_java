package ru.citysim.api.core;

/** Куда отправлять сообщения подписчикам запуска (WebSocket-слой). */
public interface Broadcaster {
    Broadcaster NONE = (runId, json) -> { };

    void send(long runId, String json);
}
