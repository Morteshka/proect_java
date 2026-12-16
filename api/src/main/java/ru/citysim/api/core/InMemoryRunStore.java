package ru.citysim.api.core;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;

/** Хранилище в памяти. Потокобезопасно; данные живут, пока жив процесс. */
public final class InMemoryRunStore implements RunStore {

    private final AtomicLong ids = new AtomicLong();
    private final AtomicLong genomeIds = new AtomicLong();
    private final Map<Long, RunInfo> runs = new ConcurrentHashMap<>();
    private final Map<Long, Data> data = new ConcurrentHashMap<>();

    private static final class Data {
        final List<Chapter> chapters = new ArrayList<>();
        final List<GenerationRecord> generations = new ArrayList<>();
        final List<GenomeRecord> genomes = new ArrayList<>();
        final TreeMap<Integer, byte[]> snapshots = new TreeMap<>();
        final TreeMap<Integer, Integer> snapshotEpoch = new TreeMap<>();
        final Map<Integer, byte[]> states = new TreeMap<>();
        final List<StoredEvent> events = new ArrayList<>();
        final TreeMap<Integer, String> metrics = new TreeMap<>();
    }

    private Data d(long runId) {
        return data.computeIfAbsent(runId, k -> new Data());
    }

    @Override
    public long createRun(RunConfig config, RunStatus status) {
        long id = ids.incrementAndGet();
        long now = System.currentTimeMillis();
        runs.put(id, new RunInfo(id, config.name, config.copy(), status, 0, now, now, null));
        d(id);
        return id;
    }

    @Override
    public void updateRun(long id, RunStatus status, int epoch, String message) {
        runs.computeIfPresent(id, (k, r) -> new RunInfo(id, r.name(), r.config(), status, epoch, r.createdAt(),
                System.currentTimeMillis(), message));
    }

    @Override
    public List<RunInfo> listRuns() {
        List<RunInfo> list = new ArrayList<>(runs.values());
        list.sort(Comparator.comparingLong(RunInfo::id).reversed());
        return list;
    }

    @Override
    public Optional<RunInfo> getRun(long id) {
        return Optional.ofNullable(runs.get(id));
    }

    @Override
    public void deleteRun(long id) {
        runs.remove(id);
        data.remove(id);
    }

    @Override
    public void saveChapter(long runId, Chapter chapter) {
        Data x = d(runId);
        synchronized (x) {
            x.chapters.removeIf(c -> c.epoch() == chapter.epoch());
            x.chapters.add(chapter);
            x.chapters.sort(Comparator.comparingInt(Chapter::epoch));
        }
    }

    @Override
    public List<Chapter> chapters(long runId) {
        Data x = d(runId);
        synchronized (x) {
            return new ArrayList<>(x.chapters);
        }
    }

    @Override
    public void saveGeneration(long runId, GenerationRecord g) {
        Data x = d(runId);
        synchronized (x) {
            x.generations.add(g);
        }
    }

    @Override
    public List<GenerationRecord> generations(long runId) {
        Data x = d(runId);
        synchronized (x) {
            return new ArrayList<>(x.generations);
        }
    }

    @Override
    public long saveGenome(GenomeRecord g) {
        long id = genomeIds.incrementAndGet();
        Data x = d(g.runId());
        synchronized (x) {
            x.genomes.add(new GenomeRecord(id, g.runId(), g.epoch(), g.attempt(), g.generation(), g.origin(),
                    g.genes(), g.fitness(), g.createdAt()));
        }
        return id;
    }

    @Override
    public List<GenomeRecord> genomes(long runId) {
        Data x = d(runId);
        synchronized (x) {
            return new ArrayList<>(x.genomes);
        }
    }

    @Override
    public Optional<GenomeRecord> genome(long runId, long genomeId) {
        return genomes(runId).stream().filter(g -> g.id() == genomeId).findFirst();
    }

    @Override
    public void saveSnapshot(long runId, int epoch, int tick, byte[] gzJson) {
        Data x = d(runId);
        synchronized (x) {
            x.snapshots.put(tick, gzJson);
            x.snapshotEpoch.put(tick, epoch);
        }
    }

    @Override
    public List<int[]> snapshotIndex(long runId) {
        Data x = d(runId);
        synchronized (x) {
            List<int[]> r = new ArrayList<>();
            for (Map.Entry<Integer, Integer> e : x.snapshotEpoch.entrySet()) {
                r.add(new int[] {e.getValue(), e.getKey()});
            }
            return r;
        }
    }

    @Override
    public Optional<byte[]> snapshot(long runId, int tick) {
        Data x = d(runId);
        synchronized (x) {
            Map.Entry<Integer, byte[]> e = x.snapshots.floorEntry(tick);
            if (e == null) {
                e = x.snapshots.ceilingEntry(tick);
            }
            return e == null ? Optional.empty() : Optional.of(e.getValue());
        }
    }

    @Override
    public void saveState(long runId, int epoch, int tick, byte[] state) {
        Data x = d(runId);
        synchronized (x) {
            x.states.put(epoch, state);
        }
    }

    @Override
    public Optional<byte[]> state(long runId, int epoch) {
        Data x = d(runId);
        synchronized (x) {
            return Optional.ofNullable(x.states.get(epoch));
        }
    }

    @Override
    public void saveEvents(long runId, List<StoredEvent> events) {
        Data x = d(runId);
        synchronized (x) {
            x.events.addAll(events);
        }
    }

    @Override
    public List<StoredEvent> events(long runId, int fromTick, int limit) {
        Data x = d(runId);
        synchronized (x) {
            List<StoredEvent> r = new ArrayList<>();
            for (StoredEvent e : x.events) {
                if (e.tick() >= fromTick) {
                    r.add(e);
                }
            }
            r.sort(Comparator.comparingInt(StoredEvent::tick));
            return r.size() > limit ? new ArrayList<>(r.subList(r.size() - limit, r.size())) : r;
        }
    }

    @Override
    public void saveMetrics(long runId, List<int[]> ticks, List<String> json) {
        Data x = d(runId);
        synchronized (x) {
            for (int k = 0; k < ticks.size(); k++) {
                x.metrics.put(ticks.get(k)[1], json.get(k));
            }
        }
    }

    @Override
    public List<String> metrics(long runId) {
        Data x = d(runId);
        synchronized (x) {
            return new ArrayList<>(x.metrics.values());
        }
    }
}
