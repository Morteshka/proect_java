package ru.citysim.simulation;

/**
 * Настройки симуляции, общие для всех городов запуска.
 *
 * @param maxAgents     предел числа жителей
 * @param upgradeWindow окно постепенного апгрейда после смены эпохи, месяцев
 * @param epochMonths   сколько месяцев длится оценка особи в эпохе
 */
public record SimSettings(int maxAgents, int upgradeWindow, int epochMonths) {

    public static final int MAX_AGENTS_LIMIT = 15_000;

    public SimSettings {
        maxAgents = Math.max(50, Math.min(MAX_AGENTS_LIMIT, maxAgents));
        upgradeWindow = Math.max(1, upgradeWindow);
        epochMonths = Math.max(24, epochMonths);
    }

    public static SimSettings defaults() {
        return new SimSettings(MAX_AGENTS_LIMIT, 48, 300);
    }
}
