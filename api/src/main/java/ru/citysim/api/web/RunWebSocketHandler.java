package ru.citysim.api.web;

import jakarta.annotation.PostConstruct;
import java.io.IOException;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.ConcurrentWebSocketSessionDecorator;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import ru.citysim.api.core.Broadcaster;
import ru.citysim.api.core.RunJson;
import ru.citysim.api.core.RunManager;
import ru.citysim.api.core.RunSession;
import ru.citysim.model.json.Json;

/**
 * WebSocket запуска. При подключении — полный снапшот города и описание запуска, дальше —
 * изменения по тикам, итоги поколений, смены эпох. Команды клиента: pause, resume, speed
 * (управляют воспроизведением живого города).
 */
@Component
@Profile("!headless")
public class RunWebSocketHandler extends TextWebSocketHandler implements Broadcaster {

    private static final int SEND_TIME_LIMIT_MS = 10_000;
    private static final int BUFFER_LIMIT = 32 * 1024 * 1024;

    private final RunManager manager;
    private final Map<Long, Set<WebSocketSession>> subscribers = new ConcurrentHashMap<>();
    private final Map<String, WebSocketSession> decorated = new ConcurrentHashMap<>();

    public RunWebSocketHandler(RunManager manager) {
        this.manager = manager;
    }

    @PostConstruct
    void register() {
        manager.setBroadcaster(this);
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) throws IOException {
        long runId = runId(session);
        RunSession run;
        try {
            run = manager.require(runId);
        } catch (RunManager.NotFoundException e) {
            session.close(CloseStatus.POLICY_VIOLATION.withReason("Запуск не найден"));
            return;
        }
        WebSocketSession s = new ConcurrentWebSocketSessionDecorator(session, SEND_TIME_LIMIT_MS, BUFFER_LIMIT);
        decorated.put(session.getId(), s);
        session.getAttributes().put("runId", runId);
        s.sendMessage(new TextMessage("{\"type\":\"run\",\"run\":" + RunJson.run(run) + "}"));
        manager.subscribe(runId, json -> sendQuietly(s, json),
                () -> subscribers.computeIfAbsent(runId, k -> ConcurrentHashMap.newKeySet()).add(s));
        s.sendMessage(new TextMessage(run.viewer().info()));
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        Object id = session.getAttributes().get("runId");
        if (!(id instanceof Long runId)) {
            return;
        }
        Map<String, Object> cmd;
        try {
            cmd = Json.obj(Json.parse(message.getPayload()));
        } catch (RuntimeException e) {
            return;
        }
        RunSession run = manager.require(runId);
        switch (Json.str(cmd, "cmd", "")) {
            case "pause" -> run.viewer().setPaused(true);
            case "resume" -> run.viewer().setPaused(false);
            case "speed" -> run.viewer().setSpeed(Json.num(cmd, "value", 2));
            default -> { }
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        WebSocketSession s = decorated.remove(session.getId());
        Object id = session.getAttributes().get("runId");
        if (s != null && id instanceof Long runId) {
            Set<WebSocketSession> set = subscribers.get(runId);
            if (set != null) {
                set.remove(s);
            }
        }
    }

    @Override
    public void send(long runId, String json) {
        Set<WebSocketSession> set = subscribers.get(runId);
        if (set == null || set.isEmpty()) {
            return;
        }
        TextMessage msg = new TextMessage(json);
        for (WebSocketSession s : set) {
            if (!s.isOpen()) {
                set.remove(s);
                continue;
            }
            try {
                s.sendMessage(msg);
            } catch (IOException | RuntimeException e) {
                set.remove(s);
            }
        }
    }

    private static void sendQuietly(WebSocketSession s, String json) {
        try {
            s.sendMessage(new TextMessage(json));
        } catch (IOException | RuntimeException e) {
            // Клиент закрылся во время подключения — уберётся в afterConnectionClosed.
        }
    }

    private static long runId(WebSocketSession session) {
        String path = session.getUri() == null ? "" : session.getUri().getPath();
        String last = path.substring(path.lastIndexOf('/') + 1);
        try {
            return Long.parseLong(last);
        } catch (NumberFormatException e) {
            return -1;
        }
    }
}
