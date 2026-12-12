package com.basketverse.backend.evaluation;

import com.basketverse.backend.audit.AuditService;
import com.basketverse.backend.common.ApiException;
import com.basketverse.backend.player.Player;
import com.basketverse.backend.player.PlayerService;
import com.basketverse.backend.sport.ProfileCodes;
import com.basketverse.backend.team.Team;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** Règles des évaluations et des objectifs (F-SUI-01, 02, 04) ; tout est validé contre le profil du sport. */
@Service
public class EvaluationService {

    private final EvaluationRepository evaluations;
    private final PlayerObjectiveRepository objectives;
    private final ProfileCodes codes;
    private final PlayerService players;
    private final AuditService audit;

    public EvaluationService(EvaluationRepository evaluations, PlayerObjectiveRepository objectives, ProfileCodes codes, PlayerService players,
                             AuditService audit) {
        this.evaluations = evaluations;
        this.objectives = objectives;
        this.codes = codes;
        this.players = players;
        this.audit = audit;
    }

    public Instant now() { return Instant.now(); }

    public LocalDate today() { return players.today(); }

    /**
     * Notes validées : compétences du profil, valeurs dans l'échelle, au moins une note. {@code allowed} limite les
     * compétences que l'évaluateur peut noter (préparateur physique : familles physiques seulement).
     */
    public Map<String, Integer> checkScores(Team team, Map<String, Integer> scores, Set<String> allowed) {
        Map<String, String> skills = codes.skills(team);
        ProfileCodes.Rating r = codes.rating(team);
        if (scores == null || scores.isEmpty()) invalid("Notez au moins une compétence");
        Map<String, Integer> out = new LinkedHashMap<>();
        for (var e : scores.entrySet()) {
            if (e.getValue() == null) continue;
            if (!skills.containsKey(e.getKey())) invalid("Compétence inconnue pour ce sport : " + e.getKey());
            if (allowed != null && !allowed.contains(e.getKey())) {
                throw new ApiException(HttpStatus.FORBIDDEN, "ACCESS_DENIED", "Vous ne pouvez noter que les compétences physiques (" + skills.get(e.getKey()) + ")");
            }
            if (e.getValue() < r.min() || e.getValue() > r.max()) {
                invalid(skills.get(e.getKey()) + " : note entre " + r.min() + " et " + r.max());
            }
            out.put(e.getKey(), e.getValue());
        }
        if (out.isEmpty()) invalid("Notez au moins une compétence");
        return out;
    }

    private void checkDate(LocalDate date) {
        if (date == null) invalid("date : obligatoire");
        if (date.isAfter(today())) invalid("Une évaluation ne peut pas être datée dans le futur");
        if (date.isBefore(today().minusYears(10))) invalid("Date d'évaluation trop ancienne");
    }

    public Evaluation create(Player p, LocalDate date, String notes, Map<String, Integer> scores, UUID userId) {
        checkDate(date);
        Evaluation e = new Evaluation(p.getId(), p.getTeam().getId(), userId, now());
        e.apply(date, blank(notes), scores, now());
        evaluations.save(e);
        players.recordHistory(p.getId(), userId, "EVALUATION", "Évaluation du " + date + " : " + scores.size() + " compétence(s) notée(s)");
        audit.record(userId, "EVALUATION_CREATED", null, "evaluation=" + e.getId());
        return e;
    }

    public void update(Evaluation e, Integer expectedVersion, LocalDate date, String notes, Map<String, Integer> scores, UUID userId) {
        if (expectedVersion == null || expectedVersion != e.getVersion()) {
            throw new ApiException(HttpStatus.CONFLICT, "STALE_VERSION", "Cette évaluation a été modifiée entre-temps. Rechargez-la.");
        }
        checkDate(date);
        e.apply(date, blank(notes), scores, now());
        audit.record(userId, "EVALUATION_UPDATED", null, "evaluation=" + e.getId());
    }

    public void delete(Evaluation e, UUID userId) {
        e.delete(now());
        audit.record(userId, "EVALUATION_DELETED", null, "evaluation=" + e.getId());
    }

    public PlayerObjective.Content checkObjective(Team team, PlayerObjective.Content c) {
        if (c.skillCode() != null) {
            String label = codes.skills(team).get(c.skillCode());
            if (label == null) invalid("Compétence inconnue pour ce sport : " + c.skillCode());
        }
        if (c.targetValue() != null) {
            ProfileCodes.Rating r = codes.rating(team);
            if (c.skillCode() == null) invalid("Une note cible demande une compétence");
            if (c.targetValue() < r.min() || c.targetValue() > r.max()) invalid("Note cible entre " + r.min() + " et " + r.max());
        }
        return new PlayerObjective.Content(c.title().trim(), blank(c.description()), c.skillCode(), c.targetValue(), c.dueDate());
    }

    public PlayerObjective createObjective(Player p, PlayerObjective.Content c, UUID userId) {
        PlayerObjective o = new PlayerObjective(p.getId(), p.getTeam().getId(), userId, now());
        o.apply(checkObjective(p.getTeam(), c), now());
        objectives.save(o);
        players.recordHistory(p.getId(), userId, "OBJECTIVE", "Objectif fixé : " + o.getTitle());
        return o;
    }

    public void updateObjective(PlayerObjective o, Team team, Integer expectedVersion, PlayerObjective.Content c, PlayerObjective.Status status, UUID userId) {
        if (expectedVersion == null || expectedVersion != o.getVersion()) {
            throw new ApiException(HttpStatus.CONFLICT, "STALE_VERSION", "Cet objectif a été modifié entre-temps. Rechargez-le.");
        }
        o.apply(checkObjective(team, c), now());
        if (status != null && status != o.getStatus()) {
            o.setStatus(status, now());
            if (status == PlayerObjective.Status.DONE) players.recordHistory(o.getPlayerId(), userId, "OBJECTIVE", "Objectif atteint : " + o.getTitle());
        }
    }

    public record LatestEvaluation(UUID playerId, String playerName, LocalDate date, Double average, Double delta) {}

    /** Dernières évaluations de l'équipe avec l'évolution de la moyenne du joueur (tableau de bord). */
    public List<LatestEvaluation> latestEvaluations(UUID teamId, List<Player> roster, List<String> skillOrder, int limit) {
        Map<UUID, List<Evaluation>> byPlayer = new LinkedHashMap<>();
        List<Evaluation> all = evaluations.findForTeam(teamId);
        for (Evaluation e : all) byPlayer.computeIfAbsent(e.getPlayerId(), k -> new ArrayList<>()).add(e);
        List<LatestEvaluation> out = new ArrayList<>();
        List<Evaluation> recent = new ArrayList<>(all);
        recent.sort(Comparator.comparing(Evaluation::getDate).thenComparing(Evaluation::getUpdatedAt).reversed());
        for (Evaluation e : recent.subList(0, Math.min(limit, recent.size()))) {
            List<Evaluation> mine = byPlayer.get(e.getPlayerId());
            int idx = mine.indexOf(e);
            Double now = ProgressAnalysis.overall(ProgressAnalysis.states(skillOrder, mine.subList(0, idx + 1)));
            Double before = idx == 0 ? null : ProgressAnalysis.overall(ProgressAnalysis.states(skillOrder, mine.subList(0, idx)));
            String name = roster.stream().filter(p -> p.getId().equals(e.getPlayerId())).findFirst().map(p -> p.getFirstName() + " " + p.getLastName()).orElse("?");
            out.add(new LatestEvaluation(e.getPlayerId(), name, e.getDate(), round1(now), now == null || before == null ? null : round1(now - before)));
        }
        return out;
    }

    /** Moyenne générale actuelle, évolution et courbe d'un joueur (tableau de bord). */
    public record PlayerSnapshot(Double overall, Double delta, List<ProgressAnalysis.SeriesPoint> series) {}

    public PlayerSnapshot playerSnapshot(Team team, UUID playerId) {
        List<Evaluation> evals = evaluations.findForPlayer(playerId);
        var states = ProgressAnalysis.states(new ArrayList<>(codes.skills(team).keySet()), evals);
        Double overall = ProgressAnalysis.overall(states);
        Double prev = ProgressAnalysis.previousOverall(states);
        return new PlayerSnapshot(round1(overall), overall == null || prev == null ? null : round1(overall - prev),
                ProgressAnalysis.series(codes.skillsByCategory(team), evals));
    }

    /** Moyenne de l'équipe semaine par semaine (8 dernières semaines). */
    public List<ProgressAnalysis.SeriesPoint> teamWeekly(UUID teamId) {
        Map<UUID, List<Evaluation>> byPlayer = new LinkedHashMap<>();
        for (Evaluation e : evaluations.findForTeam(teamId)) byPlayer.computeIfAbsent(e.getPlayerId(), k -> new ArrayList<>()).add(e);
        return ProgressAnalysis.teamWeekly(byPlayer, today(), 8);
    }

    private static Double round1(Double v) {
        return v == null ? null : Math.round(v * 10) / 10.0;
    }

    static void invalid(String message) {
        throw new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "INVALID_EVALUATION", message);
    }

    private static String blank(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
