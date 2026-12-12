package com.basketverse.backend.rotation;

import com.basketverse.backend.rotation.RotationModel.Candidate;
import com.basketverse.backend.rotation.RotationModel.Combination;
import com.basketverse.backend.rotation.RotationModel.CombinationType;
import com.basketverse.backend.rotation.RotationModel.Format;
import com.basketverse.backend.rotation.RotationModel.Issue;
import com.basketverse.backend.rotation.RotationModel.PositionRule;
import com.basketverse.backend.rotation.RotationModel.Settings;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Moteur de proposition de rotations (F-ROT-04) : planification sous contraintes, minute par minute.
 *
 * <ol>
 *   <li>Analyse des contraintes : celles qui sont impossibles sont signalées. Les impossibilités structurelles
 *       (trop peu de joueurs, groupes contradictoires, poste non couvert, cinq de départ invalide) bloquent ;
 *       les temps de jeu incompatibles sont ajustés et signalés.</li>
 *   <li>Énumération des cinq qui respectent les contraintes d'une minute (ensemble / jamais ensemble / postes).</li>
 *   <li>Construction minute par minute : à chaque minute, le cinq retenu maximise le retard de temps de jeu de ses
 *       joueurs par rapport à leur rythme cible, moins un coût par changement (plus faible entre deux périodes),
 *       sous la limite de temps de jeu consécutif. Les remplaçants désignés pour le poste du sortant sont préférés.</li>
 *   <li>Réparation : échanges minute par minute entre joueurs en excès et en déficit tant qu'un temps de jeu est
 *       hors tolérance, en ajoutant le moins de changements possible ; puis lissage des changements isolés.</li>
 * </ol>
 * Le moteur est déterministe : mêmes entrées, même proposition.
 */
public final class RotationEngine {

    public record Proposal(List<List<UUID>> planned, List<Issue> conflicts, Map<UUID, Integer> targets) {
        public boolean blocked() { return planned == null; }
    }

    static final double CHANGE_COST = 4.0;
    static final double CHANGE_COST_BETWEEN_PERIODS = 0.4;
    static final int MAX_LINEUPS = 300_000;

    private RotationEngine() {}

    public static Proposal propose(Format f, List<Candidate> roster, Settings raw) {
        Settings st = raw.normalized();
        int S = f.slots();
        int L = f.lineupSize();
        int tol = st.tolerance();
        Integer maxStint = st.maxStint();
        List<Issue> issues = new ArrayList<>();
        Map<UUID, Candidate> byId = new LinkedHashMap<>();
        roster.forEach(c -> byId.put(c.id(), c));
        List<Candidate> avail = roster.stream().filter(Candidate::available).toList();
        Set<UUID> availIds = avail.stream().map(Candidate::id).collect(Collectors.toSet());

        if (avail.size() < L) {
            issues.add(Issue.error("NOT_ENOUGH_PLAYERS",
                    "Seulement " + avail.size() + " joueur(s) disponible(s) pour " + L + " places sur le terrain.", List.of()));
            return new Proposal(null, issues, Map.of());
        }

        // --- Combinaisons : un indisponible annule un « ensemble », sort d'un « jamais ensemble ».
        List<Combination> combos = new ArrayList<>();
        for (Combination c : st.combinations()) {
            List<UUID> absent = c.players().stream().filter(id -> !availIds.contains(id)).toList();
            if (c.type() == CombinationType.TOGETHER && !absent.isEmpty()) {
                issues.add(Issue.warning("COMBINATION_UNAVAILABLE", names(absent, byId) + " indisponible : la combinaison « "
                        + names(c.players(), byId) + " ensemble » est ignorée.", c.players()));
                continue;
            }
            List<UUID> kept = c.players().stream().filter(availIds::contains).toList();
            if (kept.size() >= 2) combos.add(new Combination(c.type(), kept));
        }
        LineupRules rules = new LineupRules(combos, st.positionRules(), byId);
        for (Set<UUID> g : rules.together) {
            if (g.size() > L) {
                issues.add(Issue.error("GROUP_TOO_LARGE", "Les joueurs à garder ensemble (" + names(g, byId) + ") sont plus nombreux que les "
                        + L + " places sur le terrain.", List.copyOf(g)));
            }
            for (Set<UUID> a : rules.apart) {
                List<UUID> both = a.stream().filter(g::contains).toList();
                if (both.size() > 1) {
                    issues.add(Issue.error("CONTRADICTORY_COMBINATIONS", names(both, byId)
                            + " doivent à la fois jouer ensemble et ne jamais jouer ensemble.", both));
                }
            }
        }
        for (PositionRule r : st.positionRules()) {
            long holders = avail.stream().filter(c -> c.positions().contains(r.position())).count();
            if (holders < r.min()) {
                issues.add(Issue.error("POSITION_UNCOVERED", "Poste « " + r.position() + " » : " + r.min() + " joueur(s) exigé(s) sur le terrain, "
                        + holders + " disponible(s) seulement.", List.of()));
            }
        }

        // --- Cinq de départ.
        List<UUID> starters = st.starters();
        if (!starters.isEmpty()) {
            List<UUID> out = starters.stream().filter(id -> !availIds.contains(id)).toList();
            if (!out.isEmpty()) {
                issues.add(Issue.error("STARTER_UNAVAILABLE", names(out, byId) + " ne peut pas faire partie du cinq de départ (indisponible).", out));
            } else if (starters.size() != L) {
                issues.add(Issue.error("STARTERS_INCOMPLETE", "Le cinq de départ doit compter " + L + " joueurs.", starters));
            } else if (rules.violation(starters) != null) {
                issues.add(Issue.error("STARTERS_INVALID", "Le cinq de départ ne respecte pas les contraintes : " + explain(rules.violation(starters)) + ".", starters));
            }
        }
        if (issues.stream().anyMatch(i -> i.severity().equals("ERROR"))) return new Proposal(null, issues, Map.of());

        // --- Cinq possibles pour une minute.
        int n = avail.size();
        if (binomial(n, L) > MAX_LINEUPS) {
            issues.add(Issue.error("TOO_MANY_PLAYERS", "Trop de joueurs disponibles pour calculer une proposition (" + n + ").", List.of()));
            return new Proposal(null, issues, Map.of());
        }
        UUID[] ids = avail.stream().map(Candidate::id).toArray(UUID[]::new);
        List<int[]> lineups = new ArrayList<>();
        combinations(n, L, c -> {
            Set<UUID> set = new HashSet<>();
            for (int i : c) set.add(ids[i]);
            if (rules.violation(set) == null) lineups.add(c.clone());
        });
        if (lineups.isEmpty()) {
            issues.add(Issue.error("NO_VALID_LINEUP", "Aucun cinq ne respecte à la fois les combinaisons et les postes exigés.", List.of()));
            return new Proposal(null, issues, Map.of());
        }

        // --- Temps de jeu cibles.
        double[] target = targets(st, avail, ids, rules, S, L, tol, maxStint, f, issues, byId);

        // --- Construction minute par minute.
        int[] starterIdx = starters.isEmpty() ? null : starters.stream().mapToInt(id -> indexOf(ids, id)).sorted().toArray();
        boolean[][] on = new boolean[S][n];
        int[] played = new int[n];
        int[] run = new int[n];
        int[] prev = null;
        Map<UUID, Map<String, Integer>> benchRank = benchRanks(st.benchByPosition());
        for (int s = 0; s < S; s++) {
            int[] best = null;
            double bestScore = Double.NEGATIVE_INFINITY;
            if (s == 0 && starterIdx != null) {
                best = starterIdx;
            } else {
                for (int[] l : lineups) {
                    if (!stintOk(l, run, maxStint)) continue;
                    double score = 0;
                    for (int i : l) score += urgency(target[i], played[i], s, S, tol);
                    if (prev != null) {
                        int changes = changes(prev, l);
                        score -= changes * (f.periodStart(s) ? CHANGE_COST_BETWEEN_PERIODS : CHANGE_COST);
                        if (changes > 0) score += benchBonus(prev, l, ids, byId, benchRank);
                    }
                    if (score > bestScore + 1e-9) {
                        bestScore = score;
                        best = l;
                    }
                }
            }
            if (best == null) {
                issues.add(new Issue("PLAN_FAILED", "ERROR", "Minute " + (s + 1) + " : aucun cinq possible avec un temps de jeu consécutif limité à "
                        + maxStint + " min. Assouplissez cette limite ou les combinaisons.", List.of(), List.of(s)));
                return new Proposal(null, issues, Map.of());
            }
            boolean[] inLineup = new boolean[n];
            for (int i : best) inLineup[i] = true;
            for (int i = 0; i < n; i++) {
                on[s][i] = inLineup[i];
                if (inLineup[i]) { played[i]++; run[i]++; } else run[i] = 0;
            }
            prev = best;
        }

        repair(on, target, tol, maxStint, rules, ids, starterIdx != null, f);
        smooth(on, target, tol, maxStint, rules, ids, starterIdx != null);

        // --- Résultat.
        List<List<UUID>> plan = new ArrayList<>();
        for (int s = 0; s < S; s++) {
            List<UUID> l = new ArrayList<>();
            for (int i = 0; i < n; i++) if (on[s][i]) l.add(ids[i]);
            plan.add(l);
        }
        Map<UUID, Integer> rounded = new LinkedHashMap<>();
        for (int i = 0; i < n; i++) rounded.put(ids[i], (int) Math.round(target[i]));
        return new Proposal(plan, issues, rounded);
    }

    // ------------------------------------------------------------------ Temps de jeu cibles

    private static double[] targets(Settings st, List<Candidate> avail, UUID[] ids, LineupRules rules, int S, int L, int tol, Integer maxStint,
                                    Format f, List<Issue> issues, Map<UUID, Candidate> byId) {
        int n = ids.length;
        double[] t = new double[n];
        boolean[] fixed = new boolean[n];
        for (Map.Entry<UUID, Integer> e : st.targetMinutes().entrySet()) {
            if (e.getValue() == null) continue;
            int i = indexOf(ids, e.getKey());
            if (i < 0) {
                if (byId.containsKey(e.getKey())) {
                    issues.add(Issue.warning("TARGET_UNAVAILABLE", names(List.of(e.getKey()), byId) + " est indisponible : son temps de jeu souhaité est ignoré.",
                            List.of(e.getKey())));
                }
                continue;
            }
            t[i] = e.getValue();
            fixed[i] = true;
        }
        // Un groupe « ensemble » joue les mêmes minutes : cibles alignées sur leur moyenne.
        for (Set<UUID> g : rules.together) {
            int[] idx = g.stream().mapToInt(id -> indexOf(ids, id)).filter(i -> i >= 0).toArray();
            double sum = 0;
            int count = 0;
            double lo = Double.MAX_VALUE, hi = -1;
            for (int i : idx) if (fixed[i]) { sum += t[i]; count++; lo = Math.min(lo, t[i]); hi = Math.max(hi, t[i]); }
            if (count == 0) continue;
            if (hi - lo > 2 * tol) {
                issues.add(Issue.warning("GROUP_TARGETS_DIFFER", "Les temps de jeu souhaités de " + names(g, byId) + " diffèrent alors qu'ils jouent ensemble : "
                        + "cible commune de " + Math.round(sum / count) + " min.", List.copyOf(g)));
            }
            for (int i : idx) { t[i] = sum / count; fixed[i] = true; }
        }
        // Limite de temps de jeu consécutif : plafond atteignable.
        if (maxStint != null) {
            int cap = S - S / (maxStint + 1);
            for (int i = 0; i < n; i++) {
                if (fixed[i] && t[i] > cap) {
                    issues.add(Issue.warning("TARGET_ABOVE_STINT", names(List.of(ids[i]), byId) + " : " + Math.round(t[i]) + " min souhaitées, mais "
                            + cap + " min au plus avec " + maxStint + " min consécutives maximum.", List.of(ids[i])));
                    t[i] = cap;
                }
            }
        }
        int total = S * L;
        double fixedSum = 0;
        int free = 0;
        for (int i = 0; i < n; i++) if (fixed[i]) fixedSum += t[i]; else free++;
        if (free == 0) {
            if (Math.abs(fixedSum - total) > tol * (double) n) {
                issues.add(Issue.warning("TARGETS_INCONSISTENT", "La somme des temps de jeu souhaités (" + Math.round(fixedSum) + " min) ne correspond pas aux "
                        + total + " minutes à répartir : les temps sont ajustés proportionnellement.", List.of()));
            }
            scale(t, null, total);
        } else {
            double rest = total - fixedSum;
            if (rest < 0) {
                issues.add(Issue.warning("TARGETS_EXCEED_TOTAL", "Les temps de jeu souhaités (" + Math.round(fixedSum) + " min) dépassent les " + total
                        + " minutes à répartir : ils sont réduits proportionnellement.", List.of()));
                scale(t, fixed, total);
                rest = 0;
            }
            double share = rest / free;
            double overflow = 0;
            for (int i = 0; i < n; i++) {
                if (fixed[i]) continue;
                t[i] = Math.min(share, S);
                overflow += share - t[i];
            }
            if (overflow > tol * (double) n) {
                issues.add(Issue.warning("TARGETS_TOO_LOW", "Les temps de jeu souhaités laissent " + Math.round(rest) + " minutes à " + free
                        + " joueur(s) sans objectif : les objectifs sont augmentés.", List.of()));
                double extra = overflow;
                double sumFixed = 0;
                for (int i = 0; i < n; i++) if (fixed[i]) sumFixed += t[i];
                for (int i = 0; i < n; i++) if (fixed[i] && sumFixed > 0) t[i] = Math.min(S, t[i] + extra * t[i] / sumFixed);
            }
        }
        apartLimits(t, fixed, rules, ids, S, tol, issues, byId);
        return t;
    }

    /**
     * Des joueurs qui ne jouent jamais ensemble se partagent au plus la durée du match : les cibles des joueurs
     * sans objectif du groupe sont réduites, les minutes libérées vont aux autres joueurs sans objectif.
     */
    private static void apartLimits(double[] t, boolean[] fixed, LineupRules rules, UUID[] ids, int S, int tol, List<Issue> issues,
                                    Map<UUID, Candidate> byId) {
        Set<Integer> inApart = new HashSet<>();
        double released = 0;
        for (Set<UUID> g : rules.apart) {
            int[] idx = g.stream().mapToInt(id -> indexOf(ids, id)).filter(i -> i >= 0).toArray();
            for (int i : idx) inApart.add(i);
            double sum = 0, fixedSum = 0;
            int free = 0;
            for (int i : idx) { sum += t[i]; if (fixed[i]) fixedSum += t[i]; else free++; }
            if (sum <= S) continue;
            if (fixedSum > S + tol) {
                issues.add(Issue.warning("APART_TARGETS_EXCEED", names(g, byId) + " ne jouent jamais ensemble : ils se partagent " + S
                        + " min au plus, pour " + Math.round(fixedSum) + " min souhaitées. Les temps sont réduits proportionnellement.", List.copyOf(g)));
                for (int i : idx) {
                    double next = fixed[i] ? t[i] * S / fixedSum : 0;
                    released += t[i] - next;
                    t[i] = next;
                }
            } else {
                double share = Math.max(0, S - fixedSum) / Math.max(1, free);
                issues.add(Issue.warning("APART_TARGETS_ADJUSTED", names(g, byId) + " ne jouent jamais ensemble et se partagent " + S
                        + " min : le temps de jeu des joueurs sans objectif de ce groupe est ramené à " + Math.round(share) + " min.", List.copyOf(g)));
                for (int i : idx) {
                    if (fixed[i]) continue;
                    released += t[i] - share;
                    t[i] = share;
                }
            }
        }
        if (released <= 0) return;
        List<Integer> receivers = new ArrayList<>();
        for (int i = 0; i < t.length; i++) if (!fixed[i] && !inApart.contains(i)) receivers.add(i);
        if (receivers.isEmpty()) for (int i = 0; i < t.length; i++) if (!inApart.contains(i)) receivers.add(i);
        for (int round = 0; round < 3 && released > 1e-6 && !receivers.isEmpty(); round++) {
            double each = released / receivers.size();
            released = 0;
            for (int i : receivers) {
                double next = Math.min(S, t[i] + each);
                released += t[i] + each - next;
                t[i] = next;
            }
        }
    }

    private static void scale(double[] t, boolean[] only, double total) {
        double sum = 0;
        for (int i = 0; i < t.length; i++) if (only == null || only[i]) sum += t[i];
        if (sum <= 0) return;
        for (int i = 0; i < t.length; i++) if (only == null || only[i]) t[i] = t[i] * total / sum;
    }

    // ------------------------------------------------------------------ Construction

    /** Retard par rapport au rythme cible ; très forte priorité si le joueur doit jouer toutes les minutes restantes. */
    static double urgency(double target, int played, int s, int S, int tol) {
        double need = target - played;
        int remaining = S - s;
        double score = target * (s + 1) / S - played;
        if (need >= remaining - 0.5) score += 100;
        if (played >= target + tol) score -= 100;
        return score;
    }

    private static boolean stintOk(int[] lineup, int[] run, Integer maxStint) {
        if (maxStint == null) return true;
        for (int i : lineup) if (run[i] >= maxStint) return false;
        return true;
    }

    private static int changes(int[] a, int[] b) {
        int same = 0;
        int i = 0, j = 0;
        while (i < a.length && j < b.length) {
            if (a[i] == b[j]) { same++; i++; j++; } else if (a[i] < b[j]) i++; else j++;
        }
        return b.length - same;
    }

    private static Map<UUID, Map<String, Integer>> benchRanks(Map<String, List<UUID>> bench) {
        Map<UUID, Map<String, Integer>> out = new HashMap<>();
        bench.forEach((pos, list) -> {
            if (list == null) return;
            for (int r = 0; r < list.size(); r++) out.computeIfAbsent(list.get(r), k -> new HashMap<>()).put(pos, r);
        });
        return out;
    }

    /** Bonus quand l'entrant est un remplaçant désigné (ou au moins un joueur du poste) du sortant. */
    private static double benchBonus(int[] prev, int[] next, UUID[] ids, Map<UUID, Candidate> byId, Map<UUID, Map<String, Integer>> benchRank) {
        Set<Integer> before = Arrays.stream(prev).boxed().collect(Collectors.toSet());
        Set<Integer> after = Arrays.stream(next).boxed().collect(Collectors.toSet());
        List<Candidate> out = before.stream().filter(i -> !after.contains(i)).map(i -> byId.get(ids[i])).toList();
        double bonus = 0;
        for (int q : next) {
            if (before.contains(q)) continue;
            Candidate in = byId.get(ids[q]);
            double best = 0;
            for (Candidate o : out) {
                Integer rank = benchRank.getOrDefault(in.id(), Map.of()).get(o.mainPosition());
                if (rank != null) best = Math.max(best, 0.8 / (rank + 1));
                else if (in.positions().contains(o.mainPosition())) best = Math.max(best, 0.3);
            }
            bonus += best;
        }
        return bonus;
    }

    // ------------------------------------------------------------------ Réparation et lissage

    private static int[] counts(boolean[][] on) {
        int[] c = new int[on[0].length];
        for (boolean[] row : on) for (int i = 0; i < row.length; i++) if (row[i]) c[i]++;
        return c;
    }

    private static boolean valid(boolean[] row, LineupRules rules, UUID[] ids) {
        Set<UUID> set = new HashSet<>();
        for (int i = 0; i < row.length; i++) if (row[i]) set.add(ids[i]);
        return rules.violation(set) == null;
    }

    private static int longestRun(boolean[][] on, int player) {
        int best = 0, cur = 0;
        for (boolean[] row : on) { cur = row[player] ? cur + 1 : 0; best = Math.max(best, cur); }
        return best;
    }

    private static int changesAround(boolean[][] on, int s) {
        int c = 0;
        int n = on[0].length;
        for (int t = Math.max(1, s); t <= Math.min(on.length - 1, s + 1); t++) {
            for (int i = 0; i < n; i++) if (on[t][i] && !on[t - 1][i]) c++;
        }
        return c;
    }

    /** Échange minute par minute d'un joueur en excès contre un joueur en déficit tant qu'une cible est hors tolérance. */
    private static void repair(boolean[][] on, double[] target, int tol, Integer maxStint, LineupRules rules, UUID[] ids, boolean keepFirst, Format f) {
        int n = ids.length;
        for (int iter = 0; iter < 4000; iter++) {
            int[] played = counts(on);
            double[] dev = new double[n];
            for (int i = 0; i < n; i++) dev[i] = played[i] - target[i];
            Integer[] order = new Integer[n];
            for (int i = 0; i < n; i++) order[i] = i;
            Integer[] overs = Arrays.stream(order).filter(i -> dev[i] > 0.5).sorted((a, b) -> Double.compare(dev[b], dev[a])).toArray(Integer[]::new);
            Integer[] unders = Arrays.stream(order).filter(i -> dev[i] < -0.5).sorted((a, b) -> Double.compare(dev[a], dev[b])).toArray(Integer[]::new);
            boolean moved = false;
            search:
            for (int a : overs) {
                for (int b : unders) {
                    if (dev[a] <= tol && dev[b] >= -tol) continue;
                    int bestSlot = -1;
                    int bestCost = Integer.MAX_VALUE;
                    int[] bestSecond = null;
                    for (int s = keepFirst ? 1 : 0; s < on.length; s++) {
                        if (!on[s][a] || on[s][b]) continue;
                        int before = changesAround(on, s);
                        on[s][a] = false; on[s][b] = true;
                        int[] second = null;
                        boolean ok = maxStint == null || longestRun(on, b) <= maxStint;
                        if (ok && !valid(on[s], rules, ids)) {
                            // Échange double : un second échange (x sort, y entre) rétablit les contraintes du cinq
                            // sans éloigner x et y de leur cible.
                            second = secondSwap(on, s, a, b, dev, tol, maxStint, rules, ids);
                            ok = second != null;
                        }
                        int cost = Integer.MAX_VALUE;
                        if (ok) {
                            if (second != null) { on[s][second[0]] = false; on[s][second[1]] = true; }
                            cost = changesAround(on, s) - before + (second != null ? 1 : 0);
                            if (second != null) { on[s][second[0]] = true; on[s][second[1]] = false; }
                        }
                        on[s][a] = true; on[s][b] = false;
                        if (cost < bestCost) { bestCost = cost; bestSlot = s; bestSecond = second; }
                    }
                    if (bestSlot >= 0) {
                        on[bestSlot][a] = false;
                        on[bestSlot][b] = true;
                        if (bestSecond != null) { on[bestSlot][bestSecond[0]] = false; on[bestSlot][bestSecond[1]] = true; }
                        moved = true;
                        break search;
                    }
                }
            }
            if (!moved) return;
        }
    }

    /** Second échange (sortant, entrant) qui rend le cinq valide à la minute s, ou null ; s'applique à un cinq déjà modifié. */
    private static int[] secondSwap(boolean[][] on, int s, int a, int b, double[] dev, int tol, Integer maxStint, LineupRules rules, UUID[] ids) {
        int n = ids.length;
        int[] best = null;
        double bestScore = Double.MAX_VALUE;
        for (int x = 0; x < n; x++) {
            if (!on[s][x] || x == b) continue;
            for (int y = 0; y < n; y++) {
                if (on[s][y] || y == a) continue;
                // x perd une minute, y en gagne une : ni l'un ni l'autre ne doit sortir de sa tolérance.
                if (dev[x] - 1 < -tol || dev[y] + 1 > tol) continue;
                on[s][x] = false; on[s][y] = true;
                boolean ok = valid(on[s], rules, ids) && (maxStint == null || longestRun(on, y) <= maxStint);
                on[s][x] = true; on[s][y] = false;
                double score = Math.abs(dev[x] - 1) + Math.abs(dev[y] + 1);
                if (ok && score < bestScore) { bestScore = score; best = new int[] {x, y}; }
            }
        }
        return best;
    }

    /** Supprime les changements isolés (un joueur qui entre ou sort pour une seule minute) quand les cibles le permettent. */
    private static void smooth(boolean[][] on, double[] target, int tol, Integer maxStint, LineupRules rules, UUID[] ids, boolean keepFirst) {
        int n = ids.length;
        for (int pass = 0; pass < 3; pass++) {
            boolean changed = false;
            for (int s = keepFirst ? 1 : 0; s < on.length; s++) {
                for (int src : new int[] {s - 1, s + 1}) {
                    if (src < 0 || src >= on.length) continue;
                    if (Arrays.equals(on[s], on[src])) continue;
                    int before = changesAround(on, s);
                    int[] playedBefore = counts(on);
                    boolean[] saved = on[s].clone();
                    on[s] = on[src].clone();
                    int[] playedAfter = counts(on);
                    boolean ok = changesAround(on, s) < before;
                    for (int i = 0; ok && i < n; i++) {
                        double was = Math.abs(playedBefore[i] - target[i]);
                        double now = Math.abs(playedAfter[i] - target[i]);
                        if (now > Math.max(tol, was)) ok = false;
                    }
                    if (ok && maxStint != null) for (int i = 0; ok && i < n; i++) if (longestRun(on, i) > maxStint) ok = false;
                    if (ok) changed = true; else on[s] = saved;
                    if (ok) break;
                }
            }
            if (!changed) return;
        }
    }

    // ------------------------------------------------------------------ Utilitaires

    private static int indexOf(UUID[] ids, UUID id) {
        for (int i = 0; i < ids.length; i++) if (ids[i].equals(id)) return i;
        return -1;
    }

    static long binomial(int n, int k) {
        if (k < 0 || k > n) return 0;
        long r = 1;
        for (int i = 1; i <= k; i++) r = r * (n - k + i) / i;
        return r;
    }

    private static void combinations(int n, int k, java.util.function.Consumer<int[]> sink) {
        int[] c = new int[k];
        for (int i = 0; i < k; i++) c[i] = i;
        while (true) {
            sink.accept(c);
            int i = k - 1;
            while (i >= 0 && c[i] == n - k + i) i--;
            if (i < 0) return;
            c[i]++;
            for (int j = i + 1; j < k; j++) c[j] = c[j - 1] + 1;
        }
    }

    static String names(java.util.Collection<UUID> players, Map<UUID, Candidate> byId) {
        return players.stream().map(id -> byId.containsKey(id) ? byId.get(id).label() : "joueur inconnu").collect(Collectors.joining(", "));
    }

    static String explain(String code) {
        return switch (code) {
            case "TOGETHER" -> "des joueurs à garder ensemble sont séparés";
            case "APART" -> "des joueurs à ne jamais associer sont ensemble";
            case "POSITION" -> "un poste exigé n'est pas couvert";
            default -> code;
        };
    }
}
