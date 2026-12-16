package ru.citysim.model.catalog;

import ru.citysim.model.Category;
import ru.citysim.model.Epoch;

/**
 * Тип здания из каталога. Все числа — «на полную укомплектованность в месяц».
 * Экземпляры неизменяемы; {@link #index} — позиция в каталоге (её хранят карта и снапшоты).
 */
public final class BuildingType {
    public final int index;
    public final String id;
    public final String name;
    public final String description;
    public final Category category;
    public final Epoch epoch;
    public final int w;
    public final int h;
    /** Мест проживания (жильё). */
    public final int residents;
    /** Рабочих мест. */
    public final int jobs;
    /** Ёмкость обслуживания: учеников, пациентов, посетителей, мест в тюрьме и т.п. */
    public final int capacity;
    public final double costMaterials;
    public final double costMoney;
    /** Содержание в деньгах (с эпохи, где есть деньги). */
    public final double upkeep;
    public final int buildMonths;
    public final double food;
    public final double materials;
    public final double knowledge;
    /** Зарплата одного работника (облагается налогом). */
    public final double wage;
    /** Комфорт 0..1 — для выбора жилья, работы и досуга жителями. */
    public final double comfort;
    /** Загрязнение (отрицательное — парки, очищают воздух). */
    public final double pollution;
    /** Плата за жильё или цена услуг — «экономия» в выборе жителей. */
    public final double price;
    /** Сила (армия) или эффективность службы. */
    public final double strength;
    public final String upgradeTo;
    /** Индекс типа-апгрейда или -1. Заполняется каталогом после загрузки. */
    int upgradeIndex = -1;
    /** Основной тип, если этот — внешний вариант того же здания (другая модель, те же правила). */
    String variantOf;
    int primaryIndex = -1;

    public BuildingType(int index, String id, String name, String description, Category category, Epoch epoch,
                        int w, int h, int residents, int jobs, int capacity, double costMaterials,
                        double costMoney, double upkeep, int buildMonths, double food, double materials,
                        double knowledge, double wage, double comfort, double pollution, double price,
                        double strength, String upgradeTo) {
        this.index = index;
        this.id = id;
        this.name = name;
        this.description = description;
        this.category = category;
        this.epoch = epoch;
        this.w = w;
        this.h = h;
        this.residents = residents;
        this.jobs = jobs;
        this.capacity = capacity;
        this.costMaterials = costMaterials;
        this.costMoney = costMoney;
        this.upkeep = upkeep;
        this.buildMonths = buildMonths;
        this.food = food;
        this.materials = materials;
        this.knowledge = knowledge;
        this.wage = wage;
        this.comfort = comfort;
        this.pollution = pollution;
        this.price = price;
        this.strength = strength;
        this.upgradeTo = upgradeTo;
    }

    /** Индекс основного типа (для варианта — его основы, для основного — свой). */
    public int primaryIndex() {
        return primaryIndex < 0 ? index : primaryIndex;
    }

    public boolean isVariant() {
        return variantOf != null;
    }

    public int upgradeIndex() {
        return upgradeIndex;
    }

    @Override
    public String toString() {
        return id;
    }
}
