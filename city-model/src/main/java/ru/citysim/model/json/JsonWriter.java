package ru.citysim.model.json;

import java.util.Collection;
import java.util.Map;

/** Потоковая запись JSON. Сама расставляет запятые; методы возвращают this для цепочек. */
public final class JsonWriter {

    private final StringBuilder b;
    /** Стек: был ли уже элемент на текущем уровне. */
    private boolean[] hasItem = new boolean[32];
    private int depth;
    private boolean afterName;

    public JsonWriter() {
        this(256);
    }

    public JsonWriter(int capacity) {
        b = new StringBuilder(capacity);
    }

    private void comma() {
        if (afterName) {
            afterName = false;
            return;
        }
        if (depth > 0) {
            if (hasItem[depth]) {
                b.append(',');
            }
            hasItem[depth] = true;
        }
    }

    private void push() {
        depth++;
        if (depth >= hasItem.length) {
            boolean[] n = new boolean[hasItem.length * 2];
            System.arraycopy(hasItem, 0, n, 0, hasItem.length);
            hasItem = n;
        }
        hasItem[depth] = false;
    }

    public JsonWriter beginObject() {
        comma();
        b.append('{');
        push();
        return this;
    }

    public JsonWriter endObject() {
        depth--;
        b.append('}');
        return this;
    }

    public JsonWriter beginArray() {
        comma();
        b.append('[');
        push();
        return this;
    }

    public JsonWriter endArray() {
        depth--;
        b.append(']');
        return this;
    }

    public JsonWriter name(String name) {
        comma();
        quote(name);
        b.append(':');
        afterName = true;
        return this;
    }

    public JsonWriter value(String v) {
        comma();
        if (v == null) {
            b.append("null");
        } else {
            quote(v);
        }
        return this;
    }

    public JsonWriter value(long v) {
        comma();
        b.append(v);
        return this;
    }

    public JsonWriter value(boolean v) {
        comma();
        b.append(v);
        return this;
    }

    /** Точная запись double (кратчайшее представление, которое читается обратно в то же число). */
    public JsonWriter value(double v) {
        comma();
        appendDouble(v);
        return this;
    }

    /** Округлённая запись (для метрик и оверлеев, чтобы не раздувать трафик). */
    public JsonWriter round(double v, int decimals) {
        comma();
        if (Double.isNaN(v) || Double.isInfinite(v)) {
            b.append("null");
            return this;
        }
        double f = Math.pow(10, decimals);
        appendDouble(Math.round(v * f) / f);
        return this;
    }

    private void appendDouble(double v) {
        if (Double.isNaN(v) || Double.isInfinite(v)) {
            b.append("null");
        } else if (v == Math.rint(v) && Math.abs(v) < 1e15) {
            b.append((long) v);
        } else {
            b.append(v);
        }
    }

    public JsonWriter nullValue() {
        comma();
        b.append("null");
        return this;
    }

    /** Вставляет заранее готовый JSON-фрагмент как значение. */
    public JsonWriter raw(String json) {
        comma();
        b.append(json);
        return this;
    }

    public JsonWriter field(String name, String v) {
        return name(name).value(v);
    }

    public JsonWriter field(String name, long v) {
        return name(name).value(v);
    }

    public JsonWriter field(String name, double v) {
        return name(name).value(v);
    }

    public JsonWriter field(String name, boolean v) {
        return name(name).value(v);
    }

    public JsonWriter fieldRound(String name, double v, int decimals) {
        return name(name).round(v, decimals);
    }

    public JsonWriter array(double[] values) {
        beginArray();
        for (double v : values) {
            value(v);
        }
        return endArray();
    }

    public JsonWriter array(int[] values) {
        beginArray();
        for (int v : values) {
            value(v);
        }
        return endArray();
    }

    /** Универсальная запись: Map, Collection, массивы, числа, строки, Boolean, null. */
    public JsonWriter value(Object v) {
        if (v == null) {
            return nullValue();
        }
        if (v instanceof String s) {
            return value(s);
        }
        if (v instanceof Integer || v instanceof Long || v instanceof Short || v instanceof Byte) {
            return value(((Number) v).longValue());
        }
        if (v instanceof Number n) {
            return value(n.doubleValue());
        }
        if (v instanceof Boolean bo) {
            return value(bo.booleanValue());
        }
        if (v instanceof double[] d) {
            return array(d);
        }
        if (v instanceof int[] ints) {
            return array(ints);
        }
        if (v instanceof Map<?, ?> m) {
            beginObject();
            for (Map.Entry<?, ?> e : m.entrySet()) {
                name(String.valueOf(e.getKey()));
                value(e.getValue());
            }
            return endObject();
        }
        if (v instanceof Collection<?> c) {
            beginArray();
            for (Object o : c) {
                value(o);
            }
            return endArray();
        }
        if (v instanceof Enum<?> e) {
            return value(e.name());
        }
        return value(v.toString());
    }

    private void quote(String s) {
        b.append('"');
        for (int k = 0; k < s.length(); k++) {
            char c = s.charAt(k);
            switch (c) {
                case '"' -> b.append("\\\"");
                case '\\' -> b.append("\\\\");
                case '\n' -> b.append("\\n");
                case '\r' -> b.append("\\r");
                case '\t' -> b.append("\\t");
                default -> {
                    if (c < 0x20) {
                        b.append(String.format("\\u%04x", (int) c));
                    } else {
                        b.append(c);
                    }
                }
            }
        }
        b.append('"');
    }

    @Override
    public String toString() {
        return b.toString();
    }
}
