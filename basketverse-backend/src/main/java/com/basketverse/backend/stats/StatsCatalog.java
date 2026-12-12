package com.basketverse.backend.stats;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Catalogue des statistiques de match d'un sport (contracts/sport-profile/statistics/{sport}.json) : types de tir et
 * leur valeur, compteurs, totaux, règle de classement des tirs placés, repères forces/faiblesses. Un nouveau sport
 * n'apporte qu'un nouveau fichier (F-GEN-05).
 */
public record StatsCatalog(String sport, int version, List<Scoring> scoring, FieldGoal fieldGoal, List<Counter> counters, List<Total> totals,
                           ShotZones shotZones, List<Benchmark> benchmarks) {

    public record Scoring(String code, String label, String shortLabel, int points, boolean fieldGoal) {}
    public record FieldGoal(String code, String label, String shortLabel) {}
    public record Counter(String code, String label, String shortLabel, boolean lowerIsBetter) {}
    public record Total(String code, String label, String shortLabel, List<String> sum) {}
    public record ShotZones(String type, double rimFromBaseline, double radius, double cornerDistance, String outside, String inside) {}
    public record Benchmark(String metric, String label, double good, double poor) {
        public boolean lowerIsBetter() { return good < poor; }
    }

    /** Types d'événements saisissables : un par tir (réussi ou manqué) et un par compteur. */
    public boolean isScoring(String code) { return scoring.stream().anyMatch(s -> s.code().equals(code)); }
    public boolean isCounter(String code) { return counters.stream().anyMatch(c -> c.code().equals(code)); }

    public Scoring scoring(String code) {
        return scoring.stream().filter(s -> s.code().equals(code)).findFirst().orElse(null);
    }

    /** Libellés des métriques (pour les messages et l'interface), dans l'ordre d'affichage. */
    public Map<String, String> metricLabels() {
        Map<String, String> out = new LinkedHashMap<>();
        out.put("pts", "Points");
        for (Scoring s : scoring) out.put(s.code() + "_pct", "Réussite " + s.label().toLowerCase());
        if (fieldGoal != null) out.put(fieldGoal.code() + "_pct", "Réussite " + fieldGoal.label().toLowerCase());
        for (Counter c : counters) out.put(c.code(), c.label() + "s");
        for (Total t : totals) out.put(t.code(), t.label());
        return out;
    }

    /** Une métrique où « moins » est mieux (pertes de balle, fautes). */
    public boolean lowerIsBetter(String metric) {
        return counters.stream().anyMatch(c -> c.code().equals(metric) && c.lowerIsBetter());
    }

    public static StatsCatalog empty(String sport) {
        return new StatsCatalog(sport, 0, List.of(), null, List.of(), List.of(), null, new ArrayList<>());
    }
}
