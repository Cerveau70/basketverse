package com.basketverse.backend.evaluation;

import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

/** Calculs du suivi (F-SUI-02, 03, 05) sans base de données. */
class ProgressAnalysisTest {

    private static Evaluation eval(String date, Map<String, Integer> scores) {
        Evaluation e = new Evaluation(UUID.randomUUID(), UUID.randomUUID(), null, Instant.now());
        e.apply(LocalDate.parse(date), null, scores, Instant.now());
        return e;
    }

    @Test
    void valeursActuellesLacunesEtRecommandations() {
        // la seconde évaluation (préparateur physique) ne note que la vitesse
        List<Evaluation> evals = List.of(
                eval("2026-10-01", Map.of("tir", 6, "passe", 7, "vitesse", 5)),
                eval("2026-11-01", Map.of("vitesse", 6)),
                eval("2026-12-01", Map.of("tir", 4, "passe", 8)));
        var states = ProgressAnalysis.states(List.of("tir", "passe", "vitesse", "contre"), evals);
        assertEquals(4, states.get("tir").current());
        assertEquals(6, states.get("tir").previous());
        assertEquals(-2, states.get("tir").delta());
        assertEquals(6, states.get("vitesse").current());
        assertNull(states.get("contre").current());

        var weak = ProgressAnalysis.weaknesses(states, 5);
        assertEquals(List.of("tir"), weak.stream().map(ProgressAnalysis.Weakness::skill).toList());
        assertEquals(List.of(ProgressAnalysis.Reason.BELOW_THRESHOLD, ProgressAnalysis.Reason.REGRESSION), weak.getFirst().reasons());

        // niveau global : (4 + 8 + 6) / 3 ; avant : (6 + 7 + 5) / 3
        assertEquals(6.0, ProgressAnalysis.overall(states), 0.001);
        assertEquals(6.0, ProgressAnalysis.previousOverall(states), 0.001);

        var recs = ProgressAnalysis.recommend(weak, List.of(
                new ProgressAnalysis.Candidate("tirs", Set.of("tir", "passe")),
                new ProgressAnalysis.Candidate("course", Set.of("vitesse"))), 5, 5);
        assertEquals(1, recs.size());
        assertEquals("tirs", recs.getFirst().exercise());
        assertEquals(List.of("tir"), recs.getFirst().matchedSkills());

        Map<String, Map<String, String>> cats = new LinkedHashMap<>();
        cats.put("off", Map.of("tir", "Tir", "passe", "Passe"));
        cats.put("phy", Map.of("vitesse", "Vitesse"));
        var series = ProgressAnalysis.series(cats, evals);
        assertEquals(6.5, series.get(0).categories().get("off"));
        assertEquals(Map.of("phy", 6.0), series.get(1).categories());
    }

    @Test
    void avancementDUnObjectif() {
        assertEquals(50, ProgressAnalysis.objectiveProgress(4, 6, 8, 1));
        assertEquals(100, ProgressAnalysis.objectiveProgress(4, 9, 8, 1));
        assertEquals(0, ProgressAnalysis.objectiveProgress(6, 5, 8, 1));
        assertNull(ProgressAnalysis.objectiveProgress(4, null, 8, 1));
    }
}
