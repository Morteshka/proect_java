package ru.citysim.model.catalog;

import ru.citysim.model.Category;
import ru.citysim.model.Epoch;

/** Параметры эпохи из каталога: пороги перехода, демография, цены, веса фитнеса. */
public final class EpochSpec {
    public final Epoch epoch;
    public final String title;
    public final String description;
    public final double knowledgeThreshold;
    public final double wellbeingThreshold;
    public final int minPopulation;
    public final int holdMonths;
    public final double lifeExpectancy;
    public final double diseaseRate;
    public final double fireRate;
    public final double raidRate;
    public final double birthRate;
    public final double immigration;
    public final boolean money;
    public final double moneyGrant;
    public final double foodPrice;
    public final double materialPrice;
    public final int workAge;
    public final int retireAge;
    public final int schoolAge;
    /** Веса фитнеса: выживаемость, удовлетворённость, экономика, экология, пробки, стоимость. */
    public final double[] weights;
    /** Дополнительные условия перехода: занятость, доля жителей рядом с медициной, предел преступности. */
    public double minEmployment;
    public double minHealth;
    public double maxCrime = 1;
    /** Порог времени доезда службы в минутах по категориям (NaN — служба не нормируется). */
    public final double[] serviceMinutes;

    public EpochSpec(Epoch epoch, String title, String description, double knowledgeThreshold,
                     double wellbeingThreshold, int minPopulation, int holdMonths, double lifeExpectancy,
                     double diseaseRate, double fireRate, double raidRate, double birthRate, double immigration,
                     boolean money, double moneyGrant, double foodPrice, double materialPrice, int workAge,
                     int retireAge, int schoolAge, double[] weights, double[] serviceMinutes) {
        this.epoch = epoch;
        this.title = title;
        this.description = description;
        this.knowledgeThreshold = knowledgeThreshold;
        this.wellbeingThreshold = wellbeingThreshold;
        this.minPopulation = minPopulation;
        this.holdMonths = holdMonths;
        this.lifeExpectancy = lifeExpectancy;
        this.diseaseRate = diseaseRate;
        this.fireRate = fireRate;
        this.raidRate = raidRate;
        this.birthRate = birthRate;
        this.immigration = immigration;
        this.money = money;
        this.moneyGrant = moneyGrant;
        this.foodPrice = foodPrice;
        this.materialPrice = materialPrice;
        this.workAge = workAge;
        this.retireAge = retireAge;
        this.schoolAge = schoolAge;
        this.weights = weights;
        this.serviceMinutes = serviceMinutes;
    }

    public double serviceMinutes(Category c) {
        return serviceMinutes[c.ordinal()];
    }
}
