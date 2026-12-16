package ru.citysim.evolution;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;

class EvaluationContextTest {

    @Test
    void sameInputGivesSameSeed() {
        assertEquals(new EvaluationContext(42, 1, 7).individualSeed(),
                     new EvaluationContext(42, 1, 7).individualSeed());
    }

    @Test
    void differentIndividualsGetDifferentSeeds() {
        assertNotEquals(new EvaluationContext(42, 1, 7).individualSeed(),
                        new EvaluationContext(42, 1, 8).individualSeed());
    }
}
