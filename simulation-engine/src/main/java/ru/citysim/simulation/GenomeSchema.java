package ru.citysim.simulation;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import ru.citysim.model.Category;
import ru.citysim.model.json.JsonWriter;

/**
 * Смысл генов. Геном — вектор чисел 0..1 фиксированной длины; здесь записано,
 * какой ген за что отвечает (для симуляции и для редактора генома в клиенте).
 */
public final class GenomeSchema {

    public record Gene(int index, String key, String group, String title, String description, double def) { }

    public static final int PRIO_BASE = 0;
    public static final int COMPACT = 12;
    public static final int INDUSTRY_DISTANCE = 13;
    public static final int PARKS_NEAR_HOUSING = 14;
    public static final int SERVICES_NEAR_HOUSING = 15;
    public static final int ROAD_SPACING = 16;
    public static final int ROAD_INVESTMENT = 17;
    public static final int UPGRADE_EAGERNESS = 18;
    public static final int RESERVE = 19;
    public static final int TAX = 20;
    public static final int IMMIGRATION = 21;
    public static final int TEMPO = 22;
    public static final int AGENT_BASE = 23;
    /** Первая категория, чей ген приоритета лежит в хвосте генома. */
    static final int EXTRA_FIRST = Category.SANITATION.ordinal();
    public static final int EXTRA_BASE = AGENT_BASE + 9;

    public static final String[] AGE_GROUPS = {"Молодые", "Взрослые", "Пожилые"};
    public static final String[] CRITERIA = {"скорость", "комфорт", "экономия"};

    private static final List<Gene> GENES;
    public static final int SIZE;

    static {
        List<Gene> g = new ArrayList<>();
        String[] prioDesc = {
            "", "Как охотно город строит жильё.", "Еда: угодья, поля, фермы.", "Производство материалов и рабочих мест.",
            "Торговля: рынки, магазины, ТЦ.", "Банки увеличивают доход казны.", "Лекари, больницы, медцентры.",
            "Дозор, стража, полиция.", "Пожарные и спасатели.", "Армия для набегов, войн и бунтов.",
            "Тюрьмы для пойманных преступников.", "Школы и университеты — источник знаний для новой эпохи.",
            "Парки и досуг повышают довольство.",
            "Мусорные дворы и автобазы мусоровозов: чистота и меньше болезней.",
            "Стоянки и паркинги: машины не кружат по улицам в поисках места.",
            "Насколько рано открывать автобусные маршруты.",
            "Инвестиции в железнодорожную связь районов.",
            "Приоритет аэропорта на окраине города."
        };
        for (Category c : Category.values()) {
            if (c == Category.ADMIN || c.ordinal() >= EXTRA_FIRST) {
                continue;
            }
            g.add(new Gene(g.size(), "prio." + c.name().toLowerCase(), "Приоритеты строительства",
                    c.title(), prioDesc[c.ordinal()], c == Category.HOUSING || c == Category.FOOD ? 0.7 : 0.5));
        }
        g.add(new Gene(g.size(), "plan.compact", "Планировка", "Компактность",
                "Выше — город теснее держится центра, ниже — расползается.", 0.6));
        g.add(new Gene(g.size(), "plan.industryDistance", "Планировка", "Промзона вдали от жилья",
                "Насколько далеко держать производство от домов.", 0.5));
        g.add(new Gene(g.size(), "plan.parksNearHousing", "Планировка", "Парки у жилья",
                "Строить дома рядом с парками и досугом.", 0.5));
        g.add(new Gene(g.size(), "plan.servicesNearHousing", "Планировка", "Службы у жилья",
                "Строить дома там, где быстро доедут врач и полиция.", 0.5));
        g.add(new Gene(g.size(), "road.spacing", "Дороги", "Размер квартала",
                "Шаг дорожной сетки: от 3 до 7 клеток.", 0.4));
        g.add(new Gene(g.size(), "road.investment", "Дороги", "Борьба с пробками",
                "Как охотно прокладывать дублёры при загрузке дорог.", 0.5));
        g.add(new Gene(g.size(), "road.upgradeEagerness", "Дороги", "Скорость модернизации",
                "Как быстро после смены эпохи улучшаются дороги и здания.", 0.5));
        g.add(new Gene(g.size(), "budget.reserve", "Бюджет", "Резерв казны",
                "Какую долю запасов держать нетронутой.", 0.3));
        g.add(new Gene(g.size(), "budget.tax", "Бюджет", "Налоги",
                "Выше — больше денег, но жители недовольны.", 0.35));
        g.add(new Gene(g.size(), "growth.immigration", "Рост", "Открытость к переселенцам",
                "Насколько охотно город принимает новых жителей.", 0.6));
        g.add(new Gene(g.size(), "build.tempo", "Рост", "Темп стройки",
                "Сколько объектов город начинает за месяц.", 0.5));
        double[][] agentDefaults = {{0.8, 0.8, 0.3}, {0.8, 0.3, 0.8}, {0.3, 0.8, 0.8}};
        for (int a = 0; a < 3; a++) {
            for (int k = 0; k < 3; k++) {
                g.add(new Gene(g.size(), "agent." + a + "." + k, "Поведение жителей",
                        AGE_GROUPS[a] + ": " + CRITERIA[k],
                        "Вес критерия «" + CRITERIA[k] + "» при выборе работы, жилья и услуг.", agentDefaults[a][k]));
            }
        }
        // Категории, добавленные позже, — в конце генома: старые геномы остаются совместимыми
        for (Category c : Category.values()) {
            if (c.ordinal() >= EXTRA_FIRST) {
                g.add(new Gene(g.size(), "prio." + c.name().toLowerCase(), "Приоритеты строительства",
                        c.title(), prioDesc[c.ordinal()], 0.5));
            }
        }
        GENES = Collections.unmodifiableList(g);
        SIZE = g.size();
    }

    private GenomeSchema() { }

    public static List<Gene> genes() {
        return GENES;
    }

    public static double[] defaults() {
        double[] d = new double[SIZE];
        for (Gene g : GENES) {
            d[g.index()] = g.def();
        }
        return d;
    }

    public static int prioIndex(Category c) {
        if (c == Category.ADMIN) {
            return -1;
        }
        if (c.ordinal() >= EXTRA_FIRST) {
            return EXTRA_BASE + c.ordinal() - EXTRA_FIRST;
        }
        return PRIO_BASE + c.ordinal() - 1;
    }

    /** Приводит произвольный вектор к длине схемы и диапазону 0..1. */
    public static double[] normalize(double[] genes) {
        double[] r = defaults();
        if (genes != null) {
            for (int i = 0; i < Math.min(genes.length, r.length); i++) {
                double v = genes[i];
                r[i] = Double.isNaN(v) ? r[i] : Math.max(0, Math.min(1, v));
            }
        }
        return r;
    }

    public static String json() {
        JsonWriter w = new JsonWriter(4096);
        w.beginArray();
        for (Gene g : GENES) {
            w.beginObject().field("index", g.index()).field("key", g.key()).field("group", g.group())
                    .field("title", g.title()).field("description", g.description()).field("default", g.def())
                    .endObject();
        }
        w.endArray();
        return w.toString();
    }
}
