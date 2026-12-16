package ru.citysim.model.world;

import java.util.Arrays;

/**
 * Жители в плоских массивах (structure of arrays): до 15 000 агентов без объектов на каждого.
 * Индекс агента стабилен, пока он жив; места умерших переиспользуются.
 */
public final class Agents {
    public static final byte ALIVE = 1;
    public static final byte FEMALE = 2;
    public static final byte SICK = 4;
    public static final byte CRIMINAL = 8;
    public static final byte JAILED = 16;

    /** Число занятых слотов (верхняя граница индексов). */
    public int count;
    /** Число живых. */
    public int alive;

    public int[] ageMonths;
    public byte[] flags;
    public int[] home;
    public int[] job;
    public int[] school;
    public int[] shop;
    public int[] leisure;
    public float[] happiness;
    /** Уровень образования 0..255 (накапливается в учёбе). */
    public byte[] education;
    /** До какого месяца сидит в тюрьме. */
    public int[] until;

    private int[] free = new int[64];
    private int freeCount;

    public Agents(int capacity) {
        allocate(Math.max(16, capacity));
    }

    private void allocate(int cap) {
        ageMonths = new int[cap];
        flags = new byte[cap];
        home = filled(cap);
        job = filled(cap);
        school = filled(cap);
        shop = filled(cap);
        leisure = filled(cap);
        happiness = new float[cap];
        education = new byte[cap];
        until = new int[cap];
    }

    private static int[] filled(int n) {
        int[] a = new int[n];
        Arrays.fill(a, -1);
        return a;
    }

    public int capacity() {
        return flags.length;
    }

    private void grow() {
        int n = capacity() * 2;
        int old = capacity();
        ageMonths = Arrays.copyOf(ageMonths, n);
        flags = Arrays.copyOf(flags, n);
        home = growFilled(home, n, old);
        job = growFilled(job, n, old);
        school = growFilled(school, n, old);
        shop = growFilled(shop, n, old);
        leisure = growFilled(leisure, n, old);
        happiness = Arrays.copyOf(happiness, n);
        education = Arrays.copyOf(education, n);
        until = Arrays.copyOf(until, n);
    }

    private static int[] growFilled(int[] a, int n, int old) {
        int[] r = Arrays.copyOf(a, n);
        Arrays.fill(r, old, n, -1);
        return r;
    }

    public boolean alive(int i) {
        return (flags[i] & ALIVE) != 0;
    }

    public boolean has(int i, byte flag) {
        return (flags[i] & flag) != 0;
    }

    public void set(int i, byte flag, boolean on) {
        if (on) {
            flags[i] |= flag;
        } else {
            flags[i] &= (byte) ~flag;
        }
    }

    /** Создаёт жителя и возвращает его индекс. */
    public int spawn(int ageMonths, boolean female, int home, float happiness) {
        int i;
        if (freeCount > 0) {
            i = free[--freeCount];
        } else {
            if (count == capacity()) {
                grow();
            }
            i = count++;
        }
        this.ageMonths[i] = ageMonths;
        flags[i] = (byte) (ALIVE | (female ? FEMALE : 0));
        this.home[i] = home;
        job[i] = -1;
        school[i] = -1;
        shop[i] = -1;
        leisure[i] = -1;
        this.happiness[i] = happiness;
        education[i] = 0;
        until[i] = 0;
        alive++;
        return i;
    }

    /** Убирает жителя (смерть или отъезд). Ссылки на здания счётчики не трогает — это делает город. */
    public void remove(int i) {
        if (!alive(i)) {
            return;
        }
        flags[i] = 0;
        home[i] = -1;
        job[i] = -1;
        school[i] = -1;
        shop[i] = -1;
        leisure[i] = -1;
        alive--;
        if (freeCount == free.length) {
            free = Arrays.copyOf(free, free.length * 2);
        }
        free[freeCount++] = i;
    }

    public Agents copy() {
        Agents a = new Agents(16);
        a.count = count;
        a.alive = alive;
        a.ageMonths = ageMonths.clone();
        a.flags = flags.clone();
        a.home = home.clone();
        a.job = job.clone();
        a.school = school.clone();
        a.shop = shop.clone();
        a.leisure = leisure.clone();
        a.happiness = happiness.clone();
        a.education = education.clone();
        a.until = until.clone();
        a.free = Arrays.copyOf(free, Math.max(64, free.length));
        a.freeCount = freeCount;
        return a;
    }

    /** Свободные слоты (для сериализации). */
    public int[] freeSlots() {
        return Arrays.copyOf(free, freeCount);
    }

    public void restoreFree(int[] slots) {
        free = Arrays.copyOf(slots, Math.max(64, slots.length));
        freeCount = slots.length;
    }
}
