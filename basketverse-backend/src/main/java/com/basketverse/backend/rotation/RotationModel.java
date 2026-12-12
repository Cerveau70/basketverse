package com.basketverse.backend.rotation;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** Modèle des rotations (F-ROT-01 à 05) : format du match lu dans le profil, contraintes, joueurs, anomalies. */
public final class RotationModel {

    private RotationModel() {}

    public enum CombinationType { TOGETHER, APART }

    /** Joueurs toujours ensemble (TOGETHER) ou jamais deux d'entre eux ensemble sur le terrain (APART). */
    public record Combination(CombinationType type, List<UUID> players) {}

    /** Au moins {@code min} joueurs pouvant tenir le poste sur le terrain à chaque minute (contrainte tactique). */
    public record PositionRule(String position, int min) {}

    /**
     * Contraintes du coach. Temps de jeu souhaité en minutes (absent = réparti par le moteur), tolérance en minutes,
     * temps de jeu consécutif maximal (null = sans limite), remplaçants par poste dans l'ordre de préférence.
     */
    public record Settings(List<UUID> starters, Map<String, List<UUID>> benchByPosition, Map<UUID, Integer> targetMinutes,
                           Integer tolerance, List<Combination> combinations, List<PositionRule> positionRules, Integer maxStint) {

        public static final int DEFAULT_TOLERANCE = 2;

        public Settings normalized() {
            return new Settings(starters == null ? List.of() : List.copyOf(starters),
                    benchByPosition == null ? Map.of() : new LinkedHashMap<>(benchByPosition),
                    targetMinutes == null ? Map.of() : new LinkedHashMap<>(targetMinutes),
                    tolerance == null ? DEFAULT_TOLERANCE : tolerance,
                    combinations == null ? List.of() : new ArrayList<>(combinations),
                    positionRules == null ? List.of() : new ArrayList<>(positionRules),
                    maxStint);
        }

        public static Settings empty() {
            return new Settings(List.of(), Map.of(), Map.of(), DEFAULT_TOLERANCE, List.of(), List.of(), null);
        }
    }

    /** Format du match : nombre et durée des périodes, taille du cinq ; une case = une minute (F-ROT-01). */
    public record Format(int periods, int periodMinutes, int lineupSize, String periodLabel) {
        public int slots() { return periods * periodMinutes; }
        public int periodOf(int slot) { return slot / periodMinutes + 1; }
        public int minuteInPeriod(int slot) { return slot % periodMinutes + 1; }
        public boolean periodStart(int slot) { return slot % periodMinutes == 0; }
    }

    /** Joueur de l'effectif tel que vu par le moteur. */
    public record Candidate(UUID id, String label, Set<String> positions, String mainPosition, boolean available, String unavailableReason) {}

    /** Anomalie : contrainte impossible (moteur) ou non respectée (plan). ERROR bloque, WARNING informe. */
    public record Issue(String code, String severity, String message, List<UUID> players, List<Integer> minutes) {
        public static Issue error(String code, String message, List<UUID> players) { return new Issue(code, "ERROR", message, players, List.of()); }
        public static Issue warning(String code, String message, List<UUID> players) { return new Issue(code, "WARNING", message, players, List.of()); }
    }
}
