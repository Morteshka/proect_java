package ru.citysim.simulation;

/** Накопители за время оценки особи в эпохе: из них считается приспособленность. */
public final class FitnessStats {
    int startTick;
    int startPop;
    double startMoney;
    int months;
    double popSum;
    double happinessSum;
    double employmentSum;
    double congestionSum;
    double pollutionSum;
    double crimeSum;
    double incomeSum;
    double expensesSum;
    int deaths;
    int births;
    int maxPop;

    void reset(City c) {
        startTick = c.tick;
        startPop = c.population();
        startMoney = c.money;
        months = 0;
        popSum = 0;
        happinessSum = 0;
        employmentSum = 0;
        congestionSum = 0;
        pollutionSum = 0;
        crimeSum = 0;
        incomeSum = 0;
        expensesSum = 0;
        deaths = 0;
        births = 0;
        maxPop = startPop;
    }

    void add(City c, MetricSample s) {
        months++;
        popSum += s.population;
        happinessSum += s.happiness;
        employmentSum += s.employment;
        congestionSum += s.congestion;
        pollutionSum += s.pollution;
        crimeSum += s.crime;
        incomeSum += s.income;
        expensesSum += s.expenses;
        deaths += s.deaths;
        births += s.births;
        maxPop = Math.max(maxPop, s.population);
    }

    public int months() {
        return months;
    }

    public int startPop() {
        return startPop;
    }

    public double avg(double sum) {
        return months == 0 ? 0 : sum / months;
    }

    public double avgHappiness() {
        return avg(happinessSum);
    }

    public double avgEmployment() {
        return avg(employmentSum);
    }

    public double avgCongestion() {
        return avg(congestionSum);
    }

    public double avgPollution() {
        return avg(pollutionSum);
    }

    public double avgCrime() {
        return avg(crimeSum);
    }

    public double avgPopulation() {
        return avg(popSum);
    }

    public double incomeSum() {
        return incomeSum;
    }

    public double expensesSum() {
        return expensesSum;
    }

    public int deaths() {
        return deaths;
    }

    public int births() {
        return births;
    }

    public double startMoney() {
        return startMoney;
    }

    public int maxPop() {
        return maxPop;
    }
}
