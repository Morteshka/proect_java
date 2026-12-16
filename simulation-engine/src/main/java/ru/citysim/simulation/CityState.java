package ru.citysim.simulation;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.zip.GZIPInputStream;
import java.util.zip.GZIPOutputStream;
import ru.citysim.model.Epoch;
import ru.citysim.model.catalog.Catalog;
import ru.citysim.model.world.Agents;
import ru.citysim.model.world.Building;
import ru.citysim.model.world.CityMap;

/**
 * Полный снапшот состояния города в сжатом бинарном виде: карта, здания, жители, ресурсы,
 * состояние генератора случайных чисел. Загруженный город продолжает жить ровно так же,
 * как продолжил бы исходный.
 */
public final class CityState {

    private static final int MAGIC = 0x43495459;
    private static final int VERSION = 3;

    private CityState() { }

    public static byte[] save(City c) {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream(64 * 1024);
        try (DataOutputStream out = new DataOutputStream(new GZIPOutputStream(bytes))) {
            out.writeInt(MAGIC);
            out.writeInt(VERSION);
            out.writeInt(c.map.w);
            out.writeInt(c.map.h);
            out.writeInt(c.centerX);
            out.writeInt(c.centerY);
            out.writeInt(c.gridX);
            out.writeInt(c.gridY);
            out.writeInt(c.epoch.ordinal());
            out.writeInt(c.tick);
            out.writeInt(c.epochStartTick);
            out.writeLong(c.rng.state());
            double[] genes = c.strategy.genes;
            out.writeInt(genes.length);
            for (double g : genes) {
                out.writeDouble(g);
            }
            out.writeDouble(c.food);
            out.writeDouble(c.materials);
            out.writeDouble(c.money);
            out.writeDouble(c.knowledgeEpoch);
            out.writeDouble(c.knowledgeTotal);
            out.writeDouble(c.lastKnowledgeRate);
            out.writeInt(c.holdCounter);
            out.writeBoolean(c.thresholdReached);
            out.writeInt(c.thresholdTick);
            out.writeBoolean(c.failed);
            out.writeUTF(c.failReason == null ? "" : c.failReason);
            out.writeInt(c.bankruptMonths);
            out.writeDouble(c.emergencyTax);
            out.writeInt(c.epidemicUntil);
            out.writeInt(c.riotUntil);
            out.writeBoolean(c.revolution);
            out.writeDouble(c.mood);
            out.writeInt(c.lastCollapseLog);
            out.writeInt(c.populationMilestone);
            out.writeDouble(c.avgHappiness);
            out.writeInt(c.hwAxis);
            out.writeInt(c.hwLine);
            out.writeInt(c.map.railAxis);
            out.writeInt(c.map.railLine);

            CityMap m = c.map;
            out.write(m.terrain);
            out.write(m.resource);
            out.write(m.road);
            out.write(m.roadKind);
            writeInts(out, m.buildingAt);
            writeInts(out, m.roadUpgradeAt);
            writeFloats(out, c.load);
            writeFloats(out, c.congestion);
            writeFloats(out, c.travel);
            writeDoubles(out, c.od);
            writeFloats(out, c.svcMin);
            writeDoubles(out, c.capFactor);
            writeInts(out, c.popD);
            writeInts(out, c.unempD);
            writeInts(out, c.crimD);
            writeDoubles(out, c.happyD);
            writeFloats(out, c.crime);
            writeFloats(out, c.pollution);
            writeFloats(out, c.noise);
            out.writeBoolean(c.networkDirty);
            out.writeDouble(c.avgCongestion);
            out.writeDouble(c.avgPollution);
            out.writeDouble(c.avgCrime);
            out.writeBoolean(c.foodOk);
            out.writeDouble(c.famineDeficit);
            out.writeInt(c.employed);
            out.writeInt(c.unemployed);
            out.writeInt(c.workforce);
            out.writeInt(c.homeless);
            out.writeInt(c.students);
            out.writeInt(c.criminals);
            out.writeInt(c.jailed);
            out.writeDouble(c.income);
            out.writeDouble(c.expenses);
            out.writeDouble(c.foodBalance);
            out.writeDouble(c.foodImport);

            out.writeInt(c.nextBuildingId);
            out.writeInt(c.buildings.size());
            for (Building b : c.buildings) {
                out.writeInt(b.id);
                out.writeInt(b.type);
                out.writeInt(b.x);
                out.writeInt(b.y);
                out.writeInt(b.w);
                out.writeInt(b.h);
                out.writeInt(b.state);
                out.writeInt(b.stateUntil);
                out.writeInt(b.upgradeAt);
                out.writeInt(b.residents);
                out.writeInt(b.workers);
                out.writeInt(b.users);
                out.writeInt(b.builtTick);
                out.writeFloat(b.terrainBonus);
                out.writeInt(b.entrance);
                out.writeInt(b.district);
            }

            Agents a = c.agents;
            out.writeInt(a.count);
            out.writeInt(a.alive);
            for (int i = 0; i < a.count; i++) {
                out.writeInt(a.ageMonths[i]);
                out.writeByte(a.flags[i]);
                out.writeInt(a.home[i]);
                out.writeInt(a.job[i]);
                out.writeInt(a.school[i]);
                out.writeInt(a.shop[i]);
                out.writeInt(a.leisure[i]);
                out.writeFloat(a.happiness[i]);
                out.writeByte(a.education[i]);
                out.writeInt(a.until[i]);
            }
            int[] free = a.freeSlots();
            writeInts(out, free);
            long[] seen = c.typesSeen.toLongArray();
            out.writeInt(seen.length);
            for (long l : seen) {
                out.writeLong(l);
            }
            out.writeInt(c.log.size());
            for (CityEvent e : c.log) {
                out.writeInt(e.tick());
                out.writeUTF(e.type());
                out.writeUTF(e.text());
                out.writeInt(e.x());
                out.writeInt(e.y());
                out.writeInt(e.severity());
            }
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        return bytes.toByteArray();
    }

    public static City load(byte[] data, Catalog catalog, SimSettings settings) {
        try (DataInputStream in = new DataInputStream(new GZIPInputStream(new ByteArrayInputStream(data)))) {
            if (in.readInt() != MAGIC) {
                throw new IllegalArgumentException("Это не снапшот города");
            }
            int version = in.readInt();
            if (version < 1 || version > VERSION) {
                throw new IllegalArgumentException("Неподдерживаемая версия снапшота " + version);
            }
            int w = in.readInt();
            int h = in.readInt();
            int cx = in.readInt();
            int cy = in.readInt();
            int gx = in.readInt();
            int gy = in.readInt();
            Epoch epoch = Epoch.of(in.readInt());
            int tick = in.readInt();
            int epochStart = in.readInt();
            long rngState = in.readLong();
            double[] genes = new double[in.readInt()];
            for (int k = 0; k < genes.length; k++) {
                genes[k] = in.readDouble();
            }
            CityMap map = new CityMap(w, h);
            City c = new City(catalog, settings, map, new Agents(16), cx, cy, gx, gy, epoch, rngState, genes);
            c.tick = tick;
            c.epochStartTick = epochStart;
            c.food = in.readDouble();
            c.materials = in.readDouble();
            c.money = in.readDouble();
            c.knowledgeEpoch = in.readDouble();
            c.knowledgeTotal = in.readDouble();
            c.lastKnowledgeRate = in.readDouble();
            c.holdCounter = in.readInt();
            c.thresholdReached = in.readBoolean();
            c.thresholdTick = in.readInt();
            c.failed = in.readBoolean();
            String reason = in.readUTF();
            c.failReason = reason.isEmpty() ? null : reason;
            c.bankruptMonths = in.readInt();
            c.emergencyTax = in.readDouble();
            c.epidemicUntil = in.readInt();
            c.riotUntil = in.readInt();
            c.revolution = in.readBoolean();
            c.mood = in.readDouble();
            c.lastCollapseLog = in.readInt();
            c.populationMilestone = in.readInt();
            c.avgHappiness = in.readDouble();
            if (version >= 2) {
                c.hwAxis = in.readInt();
                c.hwLine = in.readInt();
            }
            if (version >= 3) {
                map.railAxis = in.readInt();
                map.railLine = in.readInt();
            }

            in.readFully(map.terrain);
            in.readFully(map.resource);
            in.readFully(map.road);
            if (version >= 2) {
                in.readFully(map.roadKind);
            }
            readInts(in, map.buildingAt);
            readInts(in, map.roadUpgradeAt);
            readFloats(in, c.load);
            readFloats(in, c.congestion);
            readFloats(in, c.travel);
            readDoubles(in, c.od);
            if (version < 3) {
                // До появления транспорта было 15 категорий. Порядок прежних сохранён.
                float[] svc = new float[15 * c.districts.count];
                double[] cap = new double[15];
                readFloats(in, svc);
                readDoubles(in, cap);
                System.arraycopy(svc, 0, c.svcMin, 0, svc.length);
                System.arraycopy(cap, 0, c.capFactor, 0, cap.length);
            } else {
                readFloats(in, c.svcMin);
                readDoubles(in, c.capFactor);
            }
            readInts(in, c.popD);
            readInts(in, c.unempD);
            readInts(in, c.crimD);
            readDoubles(in, c.happyD);
            readFloats(in, c.crime);
            readFloats(in, c.pollution);
            if (version >= 3) readFloats(in, c.noise);
            boolean dirty = in.readBoolean();
            c.avgCongestion = in.readDouble();
            c.avgPollution = in.readDouble();
            c.avgCrime = in.readDouble();
            c.foodOk = in.readBoolean();
            c.famineDeficit = in.readDouble();
            c.employed = in.readInt();
            c.unemployed = in.readInt();
            c.workforce = in.readInt();
            c.homeless = in.readInt();
            c.students = in.readInt();
            c.criminals = in.readInt();
            c.jailed = in.readInt();
            c.income = in.readDouble();
            c.expenses = in.readDouble();
            c.foodBalance = in.readDouble();
            c.foodImport = in.readDouble();

            c.nextBuildingId = in.readInt();
            c.bslots = new Building[Math.max(64, c.nextBuildingId + 1)];
            int nb = in.readInt();
            for (int k = 0; k < nb; k++) {
                int id = in.readInt();
                int type = in.readInt();
                int x = in.readInt();
                int y = in.readInt();
                int bw = in.readInt();
                int bh = in.readInt();
                Building b = new Building(id, type, x, y, bw, bh);
                b.state = in.readInt();
                b.stateUntil = in.readInt();
                b.upgradeAt = in.readInt();
                b.residents = in.readInt();
                b.workers = in.readInt();
                b.users = in.readInt();
                b.builtTick = in.readInt();
                b.terrainBonus = in.readFloat();
                b.entrance = in.readInt();
                b.district = in.readInt();
                c.bslots[id] = b;
                c.buildings.add(b);
            }

            Agents a = c.agents;
            int count = in.readInt();
            int alive = in.readInt();
            Agents loaded = new Agents(Math.max(16, count));
            for (int i = 0; i < count; i++) {
                loaded.ageMonths[i] = in.readInt();
                loaded.flags[i] = in.readByte();
                loaded.home[i] = in.readInt();
                loaded.job[i] = in.readInt();
                loaded.school[i] = in.readInt();
                loaded.shop[i] = in.readInt();
                loaded.leisure[i] = in.readInt();
                loaded.happiness[i] = in.readFloat();
                loaded.education[i] = in.readByte();
                loaded.until[i] = in.readInt();
            }
            loaded.count = count;
            loaded.alive = alive;
            int[] free = new int[in.readInt()];
            for (int k = 0; k < free.length; k++) {
                free[k] = in.readInt();
            }
            loaded.restoreFree(free);
            copyAgents(loaded, a);

            long[] seen = new long[in.readInt()];
            for (int k = 0; k < seen.length; k++) {
                seen[k] = in.readLong();
            }
            c.typesSeen.or(java.util.BitSet.valueOf(seen));
            int events = in.readInt();
            for (int k = 0; k < events; k++) {
                c.log.add(new CityEvent(in.readInt(), in.readUTF(), in.readUTF(), in.readInt(), in.readInt(),
                        in.readInt()));
            }
            c.roads.rebuild();
            c.districts.recompute(c.roads);
            c.networkDirty = dirty;
            c.rebuildCategoryLists();
            return c;
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static void copyAgents(Agents from, Agents to) {
        to.count = from.count;
        to.alive = from.alive;
        to.ageMonths = from.ageMonths;
        to.flags = from.flags;
        to.home = from.home;
        to.job = from.job;
        to.school = from.school;
        to.shop = from.shop;
        to.leisure = from.leisure;
        to.happiness = from.happiness;
        to.education = from.education;
        to.until = from.until;
        to.restoreFree(from.freeSlots());
    }

    private static void writeInts(DataOutputStream out, int[] a) throws IOException {
        out.writeInt(a.length);
        for (int v : a) {
            out.writeInt(v);
        }
    }

    private static void readInts(DataInputStream in, int[] a) throws IOException {
        int n = in.readInt();
        if (n != a.length) {
            throw new IOException("Неверная длина массива " + n + " вместо " + a.length);
        }
        for (int k = 0; k < n; k++) {
            a[k] = in.readInt();
        }
    }

    private static void writeDoubles(DataOutputStream out, double[] a) throws IOException {
        out.writeInt(a.length);
        for (double v : a) {
            out.writeDouble(v);
        }
    }

    private static void readDoubles(DataInputStream in, double[] a) throws IOException {
        int n = in.readInt();
        if (n != a.length) {
            throw new IOException("Неверная длина массива " + n + " вместо " + a.length);
        }
        for (int k = 0; k < n; k++) {
            a[k] = in.readDouble();
        }
    }

    private static void writeFloats(DataOutputStream out, float[] a) throws IOException {
        out.writeInt(a.length);
        for (float v : a) {
            out.writeFloat(v);
        }
    }

    private static void readFloats(DataInputStream in, float[] a) throws IOException {
        int n = in.readInt();
        if (n != a.length) {
            throw new IOException("Неверная длина массива " + n + " вместо " + a.length);
        }
        for (int k = 0; k < n; k++) {
            a[k] = in.readFloat();
        }
    }
}
