package ru.citysim.api.web;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.zip.GZIPInputStream;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import ru.citysim.api.core.RunConfig;
import ru.citysim.api.core.RunJson;
import ru.citysim.api.core.RunManager;
import ru.citysim.api.core.RunSession;
import ru.citysim.model.json.Json;

/**
 * REST API запусков. Длинная работа (эволюция, симуляция) идёт в фоне: команды отвечают сразу
 * (202 Accepted), а ход процесса приходит по WebSocket /ws/runs/{id}.
 */
@RestController
@RequestMapping(path = "/api", produces = MediaType.APPLICATION_JSON_VALUE)
public class RunController {

    private final RunManager manager;

    public RunController(RunManager manager) {
        this.manager = manager;
    }

    @GetMapping("/runs")
    public String list() {
        return RunJson.runList(manager.list());
    }

    /** Создать запуск. Параметр start=true — сразу запустить эволюцию. */
    @PostMapping(path = "/runs", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<String> create(@RequestBody(required = false) String body,
                                         @RequestParam(defaultValue = "true") boolean start) {
        RunSession s = manager.create(RunConfig.fromJson(body));
        if (start) {
            manager.start(s.id());
        }
        return ResponseEntity.status(HttpStatus.CREATED).body(RunJson.run(s));
    }

    @GetMapping("/runs/{id}")
    public String get(@PathVariable long id) {
        return RunJson.run(manager.require(id));
    }

    @DeleteMapping("/runs/{id}")
    public ResponseEntity<Void> delete(@PathVariable long id) {
        manager.require(id);
        manager.delete(id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/runs/{id}/start")
    public ResponseEntity<String> start(@PathVariable long id) {
        return ResponseEntity.accepted().body(RunJson.run(manager.start(id)));
    }

    @PostMapping("/runs/{id}/pause")
    public ResponseEntity<String> pause(@PathVariable long id) {
        return ResponseEntity.accepted().body(RunJson.run(manager.pause(id)));
    }

    @PostMapping("/runs/{id}/resume")
    public ResponseEntity<String> resume(@PathVariable long id) {
        return ResponseEntity.accepted().body(RunJson.run(manager.resume(id)));
    }

    @PostMapping("/runs/{id}/stop")
    public ResponseEntity<String> stop(@PathVariable long id) {
        return ResponseEntity.accepted().body(RunJson.run(manager.stop(id)));
    }

    /** Скорость живого города: {"speed": тиков в секунду}. */
    @PutMapping(path = "/runs/{id}/speed", consumes = MediaType.APPLICATION_JSON_VALUE)
    public String speed(@PathVariable long id, @RequestBody String body) {
        Map<String, Object> m = Json.obj(Json.parse(body));
        manager.setSpeed(id, Json.num(m, "speed", 2));
        return manager.require(id).viewer().info();
    }

    @GetMapping("/runs/{id}/generations")
    public String generations(@PathVariable long id) {
        return RunJson.generations(manager.require(id).generations());
    }

    @GetMapping("/runs/{id}/genomes")
    public String genomes(@PathVariable long id) {
        manager.require(id);
        return RunJson.genomes(manager.store().genomes(id));
    }

    @GetMapping("/runs/{id}/genomes/{genomeId}")
    public String genome(@PathVariable long id, @PathVariable long genomeId) {
        return RunJson.genome(manager.store().genome(id, genomeId)
                .orElseThrow(() -> new RunManager.NotFoundException("Геном " + genomeId + " не найден")));
    }

    /**
     * Отправить правленый геном: {"genes": [...], "mode": "inject" | "fork" | "live"}.
     * inject — в популяцию текущей эпохи; fork — новый запуск; live — стратегия живого города.
     */
    @PostMapping(path = "/runs/{id}/genomes", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<String> applyGenome(@PathVariable long id, @RequestBody String body) {
        Map<String, Object> m = Json.obj(Json.parse(body));
        double[] genes = Json.doubles(m.get("genes"));
        RunManager.GenomeResult r = manager.applyGenome(id, genes, Json.str(m, "mode", "inject"));
        return ResponseEntity.accepted().body(RunJson.genomeResult(r));
    }

    @GetMapping("/runs/{id}/snapshots")
    public String snapshots(@PathVariable long id) {
        manager.require(id);
        return RunJson.snapshotIndex(manager.store().snapshotIndex(id));
    }

    /** Снапшот истории на ближайший сохранённый месяц (для реплея). */
    @GetMapping("/runs/{id}/snapshots/{tick}")
    public String snapshot(@PathVariable long id, @PathVariable int tick) {
        byte[] gz = manager.store().snapshot(id, tick)
                .orElseThrow(() -> new RunManager.NotFoundException("Снапшотов пока нет"));
        return gunzip(gz);
    }

    @GetMapping("/runs/{id}/events")
    public String events(@PathVariable long id, @RequestParam(defaultValue = "0") int from,
                         @RequestParam(defaultValue = "1000") int limit) {
        manager.require(id);
        return RunJson.events(manager.store().events(id, from, Math.max(1, Math.min(5000, limit))));
    }

    /** Показатели истории города по месяцам (графики, сравнение). */
    @GetMapping("/runs/{id}/metrics")
    public String metrics(@PathVariable long id) {
        manager.require(id);
        return RunJson.metrics(manager.store().metrics(id));
    }

    @GetMapping("/runs/{id}/live/inspect")
    public String inspect(@PathVariable long id, @RequestParam int x, @RequestParam int y) {
        return manager.require(id).viewer().inspect(x, y);
    }

    /** Сохранить состояние живого города в файл. */
    @GetMapping(path = "/runs/{id}/live/state", produces = MediaType.APPLICATION_OCTET_STREAM_VALUE)
    public ResponseEntity<byte[]> state(@PathVariable long id) {
        byte[] data = manager.saveLiveState(id);
        if (data == null) {
            throw new RunManager.NotFoundException("Город ещё не загружен");
        }
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"city-" + id + ".city\"")
                .contentType(MediaType.APPLICATION_OCTET_STREAM).body(data);
    }

    /** Загрузить сохранённый город: появляется новый запуск, где город сразу живёт. */
    @PostMapping(path = "/runs/import", consumes = MediaType.APPLICATION_OCTET_STREAM_VALUE)
    public ResponseEntity<String> importState(@RequestBody byte[] data,
                                              @RequestParam(defaultValue = "Загруженный город") String name) {
        RunSession s = manager.importState(data, name);
        return ResponseEntity.status(HttpStatus.CREATED).body(RunJson.run(s));
    }

    @GetMapping("/compare")
    public String compare(@RequestParam long a, @RequestParam long b) {
        return RunJson.compare(manager, a, b);
    }

    static String gunzip(byte[] gz) {
        try (GZIPInputStream in = new GZIPInputStream(new ByteArrayInputStream(gz))) {
            ByteArrayOutputStream out = new ByteArrayOutputStream(gz.length * 6);
            in.transferTo(out);
            return out.toString(StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
