package com.basketverse.backend.stats;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Calcul des statistiques (F-MAT-02 à 04) : tout découle des événements saisis. Points = somme des tirs réussis
 * × leur valeur ; pourcentages = réussis / tentés (jamais une moyenne de pourcentages) ; totaux = sommes de
 * compteurs ; ligne d'équipe = somme des joueurs et des événements d'équipe. Fonctions pures.
 */
public final class StatsEngine {

    private StatsEngine() {}

    /** Événement de statistique : joueur (null = équipe), type (tir ou compteur), réussite pour un tir. */
    public record Event(UUID playerId, String type, Boolean made) {}

    /** Ligne de statistiques : valeurs entières (points, réussis, tentés, compteurs, totaux) et pourcentages (null si aucun tir). */
    public record Line(UUID playerId, Integer minutes, Map<String, Integer> values, Map<String, Double> pct) {
        public int get(String key) { return values.getOrDefault(key, 0); }
    }

    public static Line line(StatsCatalog c, UUID playerId, Integer minutes, Collection<Event> events) {
        Map<String, Integer> v = new LinkedHashMap<>();
        for (StatsCatalog.Scoring s : c.scoring()) { v.put(s.code() + "_made", 0); v.put(s.code() + "_att", 0); }
        for (StatsCatalog.Counter k : c.counters()) v.put(k.code(), 0);
        for (Event e : events) {
            StatsCatalog.Scoring s = c.scoring(e.type());
            if (s != null) {
                v.merge(s.code() + "_att", 1, Integer::sum);
                if (Boolean.TRUE.equals(e.made())) v.merge(s.code() + "_made", 1, Integer::sum);
            } else if (c.isCounter(e.type())) {
                v.merge(e.type(), 1, Integer::sum);
            }
        }
        return finish(c, playerId, minutes, v);
    }

    /** Somme de lignes (équipe, saison) : les pourcentages sont recalculés sur les sommes. */
    public static Line sum(StatsCatalog c, UUID playerId, Integer minutes, Collection<Line> lines) {
        Map<String, Integer> v = new LinkedHashMap<>();
        for (StatsCatalog.Scoring s : c.scoring()) { v.put(s.code() + "_made", 0); v.put(s.code() + "_att", 0); }
        for (StatsCatalog.Counter k : c.counters()) v.put(k.code(), 0);
        for (Line l : lines) {
            for (String key : new ArrayList<>(v.keySet())) v.merge(key, l.get(key), Integer::sum);
        }
        return finish(c, playerId, minutes, v);
    }

    private static Line finish(StatsCatalog c, UUID playerId, Integer minutes, Map<String, Integer> v) {
        Map<String, Double> pct = new LinkedHashMap<>();
        int points = 0, fgMade = 0, fgAtt = 0;
        for (StatsCatalog.Scoring s : c.scoring()) {
            int made = v.get(s.code() + "_made"), att = v.get(s.code() + "_att");
            points += made * s.points();
            pct.put(s.code() + "_pct", percent(made, att));
            if (s.fieldGoal()) { fgMade += made; fgAtt += att; }
        }
        if (c.fieldGoal() != null) {
            v.put(c.fieldGoal().code() + "_made", fgMade);
            v.put(c.fieldGoal().code() + "_att", fgAtt);
            pct.put(c.fieldGoal().code() + "_pct", percent(fgMade, fgAtt));
        }
        for (StatsCatalog.Total t : c.totals()) v.put(t.code(), t.sum().stream().mapToInt(k -> v.getOrDefault(k, 0)).sum());
        v.put("pts", points);
        return new Line(playerId, minutes, v, pct);
    }

    /** Pourcentage arrondi au dixième, null si aucune tentative. */
    public static Double percent(int made, int att) {
        return att == 0 ? null : Math.round(1000.0 * made / att) / 10.0;
    }

    /** Valeur d'une métrique dans une ligne : pourcentage (…_pct) ou valeur entière. */
    public static Double metric(Line l, String metric) {
        if (metric.endsWith("_pct")) return l.pct().get(metric);
        Integer v = l.values().get(metric);
        return v == null ? null : v.doubleValue();
    }

    // ------------------------------------------------------------------ Tirs placés sur le terrain

    /**
     * Type d'un tir placé sur le terrain (coordonnées 0–1 du tableau tactique) d'après la règle du catalogue :
     * au-delà de l'arc ou dans un corner → tir « outside » (3 points au basket), sinon « inside ».
     */
    public static String classifyShot(StatsCatalog c, double x, double y, double lengthM, double widthM) {
        StatsCatalog.ShotZones z = c.shotZones();
        if (z == null || !"arc".equals(z.type())) return null;
        double px = x * lengthM, pz = y * widthM;
        double rimX = x < 0.5 ? z.rimFromBaseline() : lengthM - z.rimFromBaseline();
        double dz = pz - widthM / 2;
        double d = Math.hypot(px - rimX, dz);
        return Math.abs(dz) >= z.cornerDistance() || d >= z.radius() ? z.outside() : z.inside();
    }

    // ------------------------------------------------------------------ Forces, faiblesses, objectifs

    public record Assessment(String metric, String label, double value, double good, double poor, String level) {}

    /**
     * Forces et faiblesses (F-MAT-04) : moyenne par match de chaque repère du catalogue (pourcentages calculés sur
     * le cumul de la saison) comparée aux seuils « bon » et « faible ».
     */
    public static List<Assessment> assess(StatsCatalog c, Line season, int games) {
        List<Assessment> out = new ArrayList<>();
        if (games == 0) return out;
        for (StatsCatalog.Benchmark b : c.benchmarks()) {
            Double raw = metric(season, b.metric());
            if (raw == null) continue;
            double value = b.metric().endsWith("_pct") ? raw : Math.round(10.0 * raw / games) / 10.0;
            boolean lower = b.lowerIsBetter();
            String level = (lower ? value <= b.good() : value >= b.good()) ? "STRENGTH"
                    : (lower ? value >= b.poor() : value <= b.poor()) ? "WEAKNESS" : "AVERAGE";
            out.add(new Assessment(b.metric(), b.label(), value, b.good(), b.poor(), level));
        }
        return out;
    }

    public enum Comparator { GTE, LTE }

    /** Objectif collectif d'un match : une métrique, un sens et une cible (ex. pertes de balle ≤ 12). */
    public record Objective(String label, String metric, Comparator comparator, double target) {}

    public record ObjectiveResult(Objective objective, Double actual, Boolean met) {}

    public static ObjectiveResult evaluate(Objective o, Line team, boolean played) {
        Double actual = played ? metric(team, o.metric()) : null;
        Boolean met = actual == null ? null : o.comparator() == Comparator.GTE ? actual >= o.target() : actual <= o.target();
        return new ObjectiveResult(o, actual, met);
    }
}
