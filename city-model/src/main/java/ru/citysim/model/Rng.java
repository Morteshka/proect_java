package ru.citysim.model;

/**
 * Детерминированный генератор SplitMix64. Состояние — одно число long,
 * поэтому город копируется и сохраняется вместе с генератором без потерь.
 */
public final class Rng {

    private long state;

    public Rng(long seed) {
        this.state = seed;
    }

    public long nextLong() {
        long z = (state += 0x9E3779B97F4A7C15L);
        z = (z ^ (z >>> 30)) * 0xBF58476D1CE4E5B9L;
        z = (z ^ (z >>> 27)) * 0x94D049BB133111EBL;
        return z ^ (z >>> 31);
    }

    /** Равномерно в [0, 1). */
    public double nextDouble() {
        return (nextLong() >>> 11) * 0x1.0p-53;
    }

    /** Равномерно в [0, bound). */
    public int nextInt(int bound) {
        if (bound <= 1) {
            return 0;
        }
        return (int) ((nextLong() >>> 1) % bound);
    }

    /** Равномерно в [from, to] включительно. */
    public int range(int from, int to) {
        return from + nextInt(to - from + 1);
    }

    public boolean chance(double p) {
        return p > 0 && nextDouble() < p;
    }

    public double gaussian() {
        double u1 = 1.0 - nextDouble();
        double u2 = nextDouble();
        return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
    }

    public long state() {
        return state;
    }

    public void setState(long state) {
        this.state = state;
    }

    public Rng copy() {
        return new Rng(state);
    }

    /** Смешивает два числа в новый seed (для производных генераторов). */
    public static long mix(long a, long b) {
        long z = a * 0x9E3779B97F4A7C15L + b + 0x632BE59BD9B4E019L;
        z = (z ^ (z >>> 30)) * 0xBF58476D1CE4E5B9L;
        z = (z ^ (z >>> 27)) * 0x94D049BB133111EBL;
        return z ^ (z >>> 31);
    }

    public static long mix(long a, long b, long c) {
        return mix(mix(a, b), c);
    }
}
