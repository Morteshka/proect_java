package ru.citysim.simulation;

import ru.citysim.model.Category;

/** Стратегия города, разобранная из генома в удобные для симуляции величины. */
public final class Strategy {
    public final double[] genes;
    /** Множитель приоритета по категориям (0.2 … 1.8). */
    public final double[] priority = new double[Category.COUNT];
    public final double compact;
    public final double industryDistance;
    public final double parksNearHousing;
    public final double servicesNearHousing;
    public final int roadSpacing;
    public final double roadInvestment;
    public final double upgradeEagerness;
    public final double reserve;
    public final double tax;
    public final double immigration;
    public final double tempo;
    /** [возрастная группа][скорость, комфорт, экономия]. */
    public final double[][] agentWeights = new double[3][3];

    public Strategy(double[] raw) {
        genes = GenomeSchema.normalize(raw);
        for (Category c : Category.values()) {
            int gi = GenomeSchema.prioIndex(c);
            priority[c.ordinal()] = gi < 0 ? 0 : 0.2 + 1.6 * genes[gi];
        }
        compact = genes[GenomeSchema.COMPACT];
        industryDistance = genes[GenomeSchema.INDUSTRY_DISTANCE];
        parksNearHousing = genes[GenomeSchema.PARKS_NEAR_HOUSING];
        servicesNearHousing = genes[GenomeSchema.SERVICES_NEAR_HOUSING];
        roadSpacing = 3 + (int) Math.round(genes[GenomeSchema.ROAD_SPACING] * 4);
        roadInvestment = genes[GenomeSchema.ROAD_INVESTMENT];
        upgradeEagerness = genes[GenomeSchema.UPGRADE_EAGERNESS];
        reserve = genes[GenomeSchema.RESERVE] * 0.5;
        tax = 0.04 + genes[GenomeSchema.TAX] * 0.3;
        immigration = genes[GenomeSchema.IMMIGRATION];
        tempo = genes[GenomeSchema.TEMPO];
        for (int a = 0; a < 3; a++) {
            for (int k = 0; k < 3; k++) {
                agentWeights[a][k] = 0.1 + 1.4 * genes[GenomeSchema.AGENT_BASE + a * 3 + k];
            }
        }
    }
}
