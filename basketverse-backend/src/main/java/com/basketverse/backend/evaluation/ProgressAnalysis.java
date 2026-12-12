package com.basketverse.backend.evaluation;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Calculs du suivi (F-SUI-02, 03, 05), sans accès aux données : valeurs actuelles et précédentes par compétence,
 * moyennes par famille, courbe de progression, points à améliorer et classement des exercices recommandés.
 * Une évaluation peut ne noter qu'une partie des compétences (ex. le préparateur physique) : la valeur actuelle
 * d'une compétence est sa note la plus récente, la valeur précédente celle d'avant.
 */
public final class ProgressAnalysis {

    private ProgressAnalysis() {}

    public enum Reason { BELOW_THRESHOLD, REGRESSION }

    public record SkillState(String code, Integer current, Integer previous, LocalDate currentDate) {
        public Integer delta() { return current == null || previous == null ? null : current - previous; }
    }

    public record Weakness(String skill, int current, Integer previous, List<Reason> reasons) {}

    public record SeriesPoint(LocalDate date, Map<String, Double> categories, double overall) {}

    public record Candidate(Object exercise, Set<String> skills) {}

    public record Recommendation(Object exercise, List<String> matchedSkills, double score) {}

    /** États des compétences du profil, dans l'ordre du profil. Les évaluations sont triées du plus ancien au plus récent. */
    public static Map<String, SkillState> states(List<String> skillOrder, List<Evaluation> evaluations) {
        Map<String, SkillState> out = new LinkedHashMap<>();
        for (String code : skillOrder) {
            Integer cur = null;
            Integer prev = null;
            LocalDate curDate = null;
            for (Evaluation e : evaluations) {
                Integer v = e.getScores().get(code);
                if (v == null) continue;
                prev = cur;
                cur = v;
                curDate = e.getDate();
            }
            out.put(code, new SkillState(code, cur, prev, curDate));
        }
        return out;
    }

    /** Points à améliorer : note actuelle sous le seuil du profil, ou en baisse par rapport à la note précédente. */
    public static List<Weakness> weaknesses(Map<String, SkillState> states, int threshold) {
        List<Weakness> out = new ArrayList<>();
        for (SkillState s : states.values()) {
            if (s.current() == null) continue;
            List<Reason> reasons = new ArrayList<>();
            if (s.current() < threshold) reasons.add(Reason.BELOW_THRESHOLD);
            if (s.previous() != null && s.current() < s.previous()) reasons.add(Reason.REGRESSION);
            if (!reasons.isEmpty()) out.add(new Weakness(s.code(), s.current(), s.previous(), reasons));
        }
        out.sort(Comparator.comparingInt(Weakness::current).thenComparing(w -> -w.reasons().size()));
        return out;
    }

    /** Courbe de progression : moyenne par famille et moyenne générale de chaque évaluation. */
    public static List<SeriesPoint> series(Map<String, Map<String, String>> categories, List<Evaluation> evaluations) {
        List<SeriesPoint> out = new ArrayList<>();
        for (Evaluation e : evaluations) {
            Map<String, Double> cats = new LinkedHashMap<>();
            for (var c : categories.entrySet()) {
                Double avg = average(c.getValue().keySet().stream().map(e.getScores()::get).filter(java.util.Objects::nonNull).toList());
                if (avg != null) cats.put(c.getKey(), round1(avg));
            }
            Double all = average(List.copyOf(e.getScores().values()));
            out.add(new SeriesPoint(e.getDate(), cats, all == null ? 0 : round1(all)));
        }
        return out;
    }

    /** Moyenne des notes actuelles (toutes compétences connues) : niveau global d'un joueur. */
    public static Double overall(Map<String, SkillState> states) {
        return average(states.values().stream().map(SkillState::current).filter(java.util.Objects::nonNull).toList());
    }

    /** Moyenne des notes précédentes connues, pour mesurer l'évolution globale. */
    public static Double previousOverall(Map<String, SkillState> states) {
        List<Integer> prev = new ArrayList<>();
        for (SkillState s : states.values()) {
            if (s.previous() != null) prev.add(s.previous());
            else if (s.current() != null) prev.add(s.current());
        }
        boolean any = states.values().stream().anyMatch(s -> s.previous() != null);
        return any ? average(prev) : null;
    }

    /**
     * Exercices recommandés (F-SUI-05) : ceux qui travaillent au moins une compétence à améliorer. Plus l'exercice
     * couvre de lacunes, et plus elles sont fortes (écart au seuil, régression), mieux il est classé.
     */
    public static List<Recommendation> recommend(List<Weakness> weak, List<Candidate> candidates, int threshold, int limit) {
        Map<String, Double> weight = new HashMap<>();
        for (Weakness w : weak) {
            double gap = Math.max(0, threshold - w.current()) + 1;
            if (w.reasons().contains(Reason.REGRESSION)) gap += 1;
            weight.put(w.skill(), gap);
        }
        List<Recommendation> out = new ArrayList<>();
        for (Candidate c : candidates) {
            List<String> matched = c.skills().stream().filter(weight::containsKey).sorted(Comparator.comparingDouble(s -> -weight.get(s))).toList();
            if (matched.isEmpty()) continue;
            double score = matched.stream().mapToDouble(weight::get).sum();
            out.add(new Recommendation(c.exercise(), matched, round1(score)));
        }
        out.sort(Comparator.comparingDouble(Recommendation::score).reversed());
        return out.subList(0, Math.min(limit, out.size()));
    }

    /** Avancement d'un objectif chiffré : de la première note connue (ou du minimum) à la cible, borné à 0–100 %. */
    public static Integer objectiveProgress(Integer start, Integer current, Integer target, int min) {
        if (current == null || target == null) return null;
        int from = start == null ? min : Math.min(start, current);
        if (target <= from) return current >= target ? 100 : 0;
        return (int) Math.max(0, Math.min(100, Math.round((current - from) * 100.0 / (target - from))));
    }

    /** Moyenne de l'équipe à chaque fin de semaine : dernière note globale connue de chaque joueur à cette date. */
    public static List<SeriesPoint> teamWeekly(Map<java.util.UUID, List<Evaluation>> byPlayer, LocalDate today, int weeks) {
        List<SeriesPoint> out = new ArrayList<>();
        for (int i = weeks - 1; i >= 0; i--) {
            LocalDate end = today.minus(i, ChronoUnit.WEEKS);
            List<Double> levels = new ArrayList<>();
            for (List<Evaluation> evals : byPlayer.values()) {
                Map<String, Integer> latest = new HashMap<>();
                for (Evaluation e : evals) if (!e.getDate().isAfter(end)) latest.putAll(e.getScores());
                Double avg = average(List.copyOf(latest.values()));
                if (avg != null) levels.add(avg);
            }
            Double team = levels.isEmpty() ? null : levels.stream().mapToDouble(d -> d).average().orElse(0);
            if (team != null) out.add(new SeriesPoint(end, Map.of(), round1(team)));
        }
        return out;
    }

    static Double average(List<Integer> values) {
        if (values.isEmpty()) return null;
        return values.stream().mapToInt(Integer::intValue).average().orElse(0);
    }

    static double round1(double v) {
        return Math.round(v * 10) / 10.0;
    }
}
