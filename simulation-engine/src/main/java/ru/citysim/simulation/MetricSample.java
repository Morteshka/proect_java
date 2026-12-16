package ru.citysim.simulation;

import ru.citysim.model.json.JsonWriter;

/** Показатели города за один месяц — для графиков, журнала и фитнеса. */
public final class MetricSample {
    public int tick;
    public int epoch;
    public int population;
    public int births;
    public int deaths;
    public int deathsOld;
    public int deathsDisease;
    public int deathsCrime;
    public int deathsOther;
    public int immigrants;
    public int emigrants;
    public double happiness;
    public double employment;
    public int unemployed;
    public int homeless;
    public int students;
    public int criminals;
    public int jailed;
    public double food;
    public double foodBalance;
    public double materials;
    public double money;
    public double income;
    public double expenses;
    public double knowledge;
    public double knowledgeRate;
    public double knowledgeThreshold;
    public double wellbeingThreshold;
    public double congestion;
    public double pollution;
    public double crime;
    public double healthCoverage;
    public int buildings;
    public int roadTiles;
    public boolean epidemic;
    /** 0 — спокойно, 1 — бунт, 2 — революция. */
    public int riot;

    public static final String[] KEYS = {"tick", "epoch", "population", "births", "deaths", "deathsOld",
        "deathsDisease", "deathsCrime", "deathsOther", "immigrants", "emigrants", "happiness", "employment",
        "unemployed", "homeless", "students", "criminals", "jailed", "food", "foodBalance", "materials", "money",
        "income", "expenses", "knowledge", "knowledgeRate", "knowledgeThreshold", "wellbeingThreshold",
        "congestion", "pollution", "crime", "healthCoverage", "buildings", "roadTiles", "epidemic", "riot"};

    public double get(String key) {
        return switch (key) {
            case "tick" -> tick;
            case "epoch" -> epoch;
            case "population" -> population;
            case "births" -> births;
            case "deaths" -> deaths;
            case "deathsOld" -> deathsOld;
            case "deathsDisease" -> deathsDisease;
            case "deathsCrime" -> deathsCrime;
            case "deathsOther" -> deathsOther;
            case "immigrants" -> immigrants;
            case "emigrants" -> emigrants;
            case "happiness" -> happiness;
            case "employment" -> employment;
            case "unemployed" -> unemployed;
            case "homeless" -> homeless;
            case "students" -> students;
            case "criminals" -> criminals;
            case "jailed" -> jailed;
            case "food" -> food;
            case "foodBalance" -> foodBalance;
            case "materials" -> materials;
            case "money" -> money;
            case "income" -> income;
            case "expenses" -> expenses;
            case "knowledge" -> knowledge;
            case "knowledgeRate" -> knowledgeRate;
            case "knowledgeThreshold" -> knowledgeThreshold;
            case "wellbeingThreshold" -> wellbeingThreshold;
            case "congestion" -> congestion;
            case "pollution" -> pollution;
            case "crime" -> crime;
            case "healthCoverage" -> healthCoverage;
            case "buildings" -> buildings;
            case "roadTiles" -> roadTiles;
            case "epidemic" -> epidemic ? 1 : 0;
            case "riot" -> riot;
            default -> Double.NaN;
        };
    }

    public void write(JsonWriter w) {
        w.beginObject();
        for (String k : KEYS) {
            w.name(k).round(get(k), 3);
        }
        w.endObject();
    }

    public String toJson() {
        JsonWriter w = new JsonWriter(800);
        write(w);
        return w.toString();
    }
}
