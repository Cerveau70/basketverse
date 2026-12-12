package com.basketverse.backend.rotation;

import com.basketverse.backend.rotation.RotationModel.Candidate;
import com.basketverse.backend.rotation.RotationModel.Combination;
import com.basketverse.backend.rotation.RotationModel.CombinationType;
import com.basketverse.backend.rotation.RotationModel.Format;
import com.basketverse.backend.rotation.RotationModel.Issue;
import com.basketverse.backend.rotation.RotationModel.PositionRule;
import com.basketverse.backend.rotation.RotationModel.Settings;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Lecture d'un plan de rotation (F-ROT-02, F-ROT-05) : temps de jeu et temps sur le banc de chaque joueur,
 * changements prévus et effectués, contraintes non respectées. Calculé par le serveur, jamais par le client.
 */
public final class RotationAnalysis {

    public enum TargetStatus { NONE, OK, BELOW, ABOVE }

    public record PlayerStat(UUID playerId, int plannedMinutes, int benchMinutes, Integer actualMinutes, Integer targetMinutes,
                             TargetStatus targetStatus, int longestStint, boolean starter) {}

    /** Changement à une minute : entrants et sortants ; {@code done} null tant que la minute n'est pas jouée. */
    public record Change(int slot, int period, int minute, List<UUID> out, List<UUID> in, Boolean done) {}

    public record Analysis(List<PlayerStat> players, List<Change> planned, List<Change> unplanned, List<Issue> violations, int playedSlots) {}

    private RotationAnalysis() {}

    public static Analysis analyze(Format f, List<Candidate> roster, Settings raw, List<List<UUID>> planned, List<List<UUID>> actual) {
        Settings st = raw.normalized();
        int S = f.slots();
        Map<UUID, Candidate> byId = new LinkedHashMap<>();
        roster.forEach(c -> byId.put(c.id(), c));
        List<List<UUID>> plan = planned == null ? List.of() : planned;
        List<List<UUID>> real = actual == null ? List.of() : actual;
        boolean hasPlan = plan.size() == S;
        int playedSlots = 0;
        for (int s = 0; s < real.size(); s++) if (real.get(s) != null) playedSlots = s + 1;

        List<PlayerStat> stats = new ArrayList<>();
        for (Candidate c : roster) {
            int minutes = 0, longest = 0, run = 0;
            if (hasPlan) {
                for (List<UUID> l : plan) {
                    if (l.contains(c.id())) { minutes++; run++; longest = Math.max(longest, run); } else run = 0;
                }
            }
            Integer actualMinutes = null;
            if (playedSlots > 0) {
                int a = 0;
                for (List<UUID> l : real) if (l != null && l.contains(c.id())) a++;
                actualMinutes = a;
            }
            Integer target = st.targetMinutes().get(c.id());
            TargetStatus ts = TargetStatus.NONE;
            if (target != null && hasPlan) {
                ts = minutes < target - st.tolerance() ? TargetStatus.BELOW : minutes > target + st.tolerance() ? TargetStatus.ABOVE : TargetStatus.OK;
            }
            stats.add(new PlayerStat(c.id(), minutes, c.available() ? S - minutes : 0, actualMinutes, target, ts, longest,
                    hasPlan && plan.get(0).contains(c.id())));
        }

        List<Change> changes = new ArrayList<>();
        List<Change> unplanned = new ArrayList<>();
        if (hasPlan) {
            for (int s = 1; s < S; s++) {
                List<UUID> out = minus(plan.get(s - 1), plan.get(s));
                List<UUID> in = minus(plan.get(s), plan.get(s - 1));
                if (out.isEmpty()) continue;
                Boolean done = null;
                List<UUID> now = s < real.size() ? real.get(s) : null;
                if (now != null) done = now.containsAll(in) && out.stream().noneMatch(now::contains);
                changes.add(new Change(s, f.periodOf(s), f.minuteInPeriod(s), out, in, done));
            }
        }
        for (int s = 1; s < real.size(); s++) {
            List<UUID> before = real.get(s - 1), now = real.get(s);
            if (before == null || now == null) continue;
            List<UUID> out = minus(before, now), in = minus(now, before);
            if (out.isEmpty()) continue;
            boolean expected = hasPlan && new HashSet<>(minus(plan.get(s - 1), plan.get(s))).equals(new HashSet<>(out))
                    && new HashSet<>(minus(plan.get(s), plan.get(s - 1))).equals(new HashSet<>(in));
            if (!expected) unplanned.add(new Change(s, f.periodOf(s), f.minuteInPeriod(s), out, in, true));
        }

        List<Issue> violations = hasPlan ? violations(f, st, plan, byId, stats) : List.of();
        return new Analysis(stats, changes, unplanned, violations, playedSlots);
    }

    private static List<Issue> violations(Format f, Settings st, List<List<UUID>> plan, Map<UUID, Candidate> byId, List<PlayerStat> stats) {
        List<Issue> out = new ArrayList<>();
        int S = f.slots();
        // Joueur devenu indisponible depuis l'enregistrement du plan (F-EFF-04).
        Set<UUID> reported = new HashSet<>();
        for (int s = 0; s < S; s++) {
            for (UUID id : plan.get(s)) {
                Candidate c = byId.get(id);
                if (c != null && !c.available() && reported.add(id)) {
                    out.add(new Issue("UNAVAILABLE_ON_COURT", "ERROR", c.label() + " est indisponible" + (c.unavailableReason() == null ? "" : " (" + c.unavailableReason() + ")")
                            + " mais figure dans la rotation.", List.of(id), slotsOf(plan, id)));
                }
            }
        }
        if (!st.starters().isEmpty() && !new HashSet<>(st.starters()).equals(new HashSet<>(plan.get(0)))) {
            out.add(new Issue("STARTERS_DIFFER", "WARNING", "Le cinq de la première minute diffère du cinq de départ choisi.", st.starters(), List.of(0)));
        }
        for (Combination raw : st.combinations()) {
            // Même règle que le moteur : un indisponible annule un « ensemble » et sort d'un « jamais ensemble ».
            List<UUID> present = raw.players().stream().filter(id -> byId.containsKey(id) && byId.get(id).available()).toList();
            if (raw.type() == CombinationType.TOGETHER && present.size() != raw.players().size()) continue;
            if (present.size() < 2) continue;
            Combination c = new Combination(raw.type(), present);
            List<Integer> bad = new ArrayList<>();
            for (int s = 0; s < S; s++) {
                long in = c.players().stream().filter(plan.get(s)::contains).count();
                boolean broken = c.type() == CombinationType.TOGETHER ? in != 0 && in != c.players().size() : in > 1;
                if (broken) bad.add(s);
            }
            if (!bad.isEmpty()) {
                String what = c.type() == CombinationType.TOGETHER ? " ne sont pas ensemble" : " sont ensemble alors qu'ils ne doivent jamais l'être";
                out.add(new Issue(c.type() == CombinationType.TOGETHER ? "TOGETHER_BROKEN" : "APART_BROKEN", "WARNING",
                        RotationEngine.names(c.players(), byId) + what + " (" + ranges(bad) + ").", c.players(), bad));
            }
        }
        for (PositionRule r : st.positionRules()) {
            List<Integer> bad = new ArrayList<>();
            for (int s = 0; s < S; s++) {
                long n = plan.get(s).stream().map(byId::get).filter(c -> c != null && c.positions().contains(r.position())).count();
                if (n < r.min()) bad.add(s);
            }
            if (!bad.isEmpty()) {
                out.add(new Issue("POSITION_SHORT", "WARNING", "Poste « " + r.position() + " » : moins de " + r.min() + " joueur(s) sur le terrain (" + ranges(bad) + ").",
                        List.of(), bad));
            }
        }
        for (PlayerStat p : stats) {
            Candidate c = byId.get(p.playerId());
            if (st.maxStint() != null && p.longestStint() > st.maxStint()) {
                out.add(new Issue("STINT_TOO_LONG", "WARNING", c.label() + " joue " + p.longestStint() + " min d'affilée (maximum " + st.maxStint() + " min).",
                        List.of(p.playerId()), List.of()));
            }
            if (p.targetStatus() == TargetStatus.BELOW || p.targetStatus() == TargetStatus.ABOVE) {
                out.add(new Issue("TARGET_MISSED", "WARNING", c.label() + " : " + p.plannedMinutes() + " min prévues pour " + p.targetMinutes() + " min souhaitées.",
                        List.of(p.playerId()), List.of()));
            }
        }
        return out;
    }

    private static List<UUID> minus(List<UUID> a, List<UUID> b) {
        return a.stream().filter(x -> !b.contains(x)).toList();
    }

    private static List<Integer> slotsOf(List<List<UUID>> plan, UUID id) {
        List<Integer> out = new ArrayList<>();
        for (int s = 0; s < plan.size(); s++) if (plan.get(s).contains(id)) out.add(s);
        return out;
    }

    /** « min 3 à 6, min 12 » à partir d'indices de minutes (0 = première minute). */
    static String ranges(List<Integer> slots) {
        StringBuilder sb = new StringBuilder();
        int i = 0;
        while (i < slots.size()) {
            int j = i;
            while (j + 1 < slots.size() && slots.get(j + 1) == slots.get(j) + 1) j++;
            if (!sb.isEmpty()) sb.append(", ");
            sb.append("min ").append(slots.get(i) + 1);
            if (j > i) sb.append(" à ").append(slots.get(j) + 1);
            i = j + 1;
        }
        return sb.toString();
    }
}
