package com.basketverse.backend.evaluation;

import com.basketverse.backend.common.ApiException;
import com.basketverse.backend.common.CurrentUser;
import com.basketverse.backend.player.Player;
import com.basketverse.backend.player.PlayerRepository;
import com.basketverse.backend.sport.ProfileCodes;
import com.basketverse.backend.team.Permission;
import com.basketverse.backend.team.Team;
import com.basketverse.backend.team.TeamAccess;
import com.basketverse.backend.team.TeamRepository;
import com.basketverse.backend.training.Exercise;
import com.basketverse.backend.training.ExerciseAssignment;
import com.basketverse.backend.training.ExerciseAssignmentRepository;
import com.basketverse.backend.training.ExerciseRepository;
import com.basketverse.backend.user.AppUserRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * Suivi des joueurs (F-SUI-01 à 05). Lecture : l'encadrement, ou le joueur pour lui-même (R-05).
 * Notation : EVALUATIONS_WRITE (toutes les compétences) ou PHYSICAL_EVALUATIONS_WRITE (familles physiques).
 */
@RestController
public class EvaluationController {

    // ------------------------------------------------------------------ Contrats

    public record EvaluationRequest(@NotNull LocalDate date, @Size(max = 2000) String notes, @NotNull Map<String, Integer> scores, Integer version) {}

    public record EvaluationView(UUID id, UUID playerId, LocalDate date, String evaluatorName, String notes, Map<String, Integer> scores,
                                 Double average, int version, boolean editable) {}

    public record ObjectiveRequest(@NotBlank @Size(max = 160) String title, @Size(max = 1000) String description, @Size(max = 40) String skillCode,
                                   Integer targetValue, LocalDate dueDate, PlayerObjective.Status status, Integer version) {}

    public record ObjectiveView(UUID id, String title, String description, String skillCode, String skillLabel, Integer targetValue,
                                Integer currentValue, Integer progressPercent, boolean reached, LocalDate dueDate, boolean overdue,
                                PlayerObjective.Status status, int version) {}

    public record SkillView(String code, String label, Integer current, Integer previous, Integer delta, LocalDate evaluatedOn) {}

    public record CategoryView(String code, String label, Double average, Double previousAverage, List<SkillView> skills) {}

    public record WeaknessView(String skill, String label, String category, int current, Integer previous, List<ProgressAnalysis.Reason> reasons) {}

    public record RecommendationView(UUID exerciseId, String name, String objective, int durationMin, int difficulty, List<String> skills,
                                     List<String> skillLabels, double score, boolean assigned) {}

    public record Rating(int min, int max, int threshold) {}

    public record ProgressReport(UUID playerId, Rating rating, int evaluationCount, LocalDate lastEvaluation, Double overall, Double overallDelta,
                                 List<CategoryView> categories, List<ProgressAnalysis.SeriesPoint> series, List<WeaknessView> weaknesses,
                                 List<RecommendationView> recommendations, List<ObjectiveView> objectives, boolean canEvaluate,
                                 boolean physicalOnly, List<String> physicalSkills) {}

    public record PlayerOverview(UUID playerId, String firstName, String lastName, Integer jerseyNumber, LocalDate lastEvaluation,
                                 Double overall, Double overallDelta, int weaknesses, int openObjectives, int overdueObjectives) {}

    public record TeamProgress(Rating rating, List<PlayerOverview> players, List<ProgressAnalysis.SeriesPoint> weekly,
                               List<EvaluationService.LatestEvaluation> latest) {}

    // ------------------------------------------------------------------

    private final EvaluationRepository evaluations;
    private final PlayerObjectiveRepository objectives;
    private final PlayerRepository players;
    private final TeamRepository teams;
    private final ExerciseRepository exercises;
    private final ExerciseAssignmentRepository assignments;
    private final AppUserRepository users;
    private final ProfileCodes codes;
    private final EvaluationService service;
    private final TeamAccess access;

    public EvaluationController(EvaluationRepository evaluations, PlayerObjectiveRepository objectives, PlayerRepository players, TeamRepository teams,
                                ExerciseRepository exercises, ExerciseAssignmentRepository assignments, AppUserRepository users, ProfileCodes codes,
                                EvaluationService service, TeamAccess access) {
        this.evaluations = evaluations;
        this.objectives = objectives;
        this.players = players;
        this.teams = teams;
        this.exercises = exercises;
        this.assignments = assignments;
        this.users = users;
        this.codes = codes;
        this.service = service;
        this.access = access;
    }

    // ------------------------------------------------------------------ Évaluations (F-SUI-01, 02)

    @GetMapping("/api/v1/players/{playerId}/evaluations")
    @Transactional(readOnly = true)
    public List<EvaluationView> list(@PathVariable UUID playerId) {
        Player p = readable(playerId);
        Writer w = writer(p.getTeam());
        List<Evaluation> list = new ArrayList<>(evaluations.findForPlayer(playerId));
        java.util.Collections.reverse(list);
        return list.stream().map(e -> view(e, w)).toList();
    }

    @PostMapping("/api/v1/players/{playerId}/evaluations")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public EvaluationView create(@PathVariable UUID playerId, @Valid @RequestBody EvaluationRequest body) {
        CurrentUser me = CurrentUser.get();
        Player p = existing(playerId);
        Writer w = requireWriter(p.getTeam(), me, "player=" + playerId + " evaluation");
        Map<String, Integer> scores = service.checkScores(p.getTeam(), body.scores(), w.allowed());
        return view(service.create(p, body.date(), body.notes(), scores, me.id()), w);
    }

    @PutMapping("/api/v1/evaluations/{id}")
    @Transactional
    public EvaluationView update(@PathVariable UUID id, @Valid @RequestBody EvaluationRequest body) {
        CurrentUser me = CurrentUser.get();
        Evaluation e = evaluation(id);
        Player p = existing(e.getPlayerId());
        Writer w = requireWriter(p.getTeam(), me, "evaluation=" + id);
        if (!w.canEdit(e)) access.denied(me, "evaluation=" + id + " hors compétences physiques");
        Map<String, Integer> scores = service.checkScores(p.getTeam(), body.scores(), w.allowed());
        service.update(e, body.version(), body.date(), body.notes(), scores, me.id());
        evaluations.flush();
        return view(e, w);
    }

    @DeleteMapping("/api/v1/evaluations/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void delete(@PathVariable UUID id) {
        CurrentUser me = CurrentUser.get();
        Evaluation e = evaluation(id);
        Player p = existing(e.getPlayerId());
        Writer w = requireWriter(p.getTeam(), me, "evaluation=" + id);
        if (!w.canEdit(e)) access.denied(me, "evaluation=" + id + " hors compétences physiques");
        service.delete(e, me.id());
    }

    // ------------------------------------------------------------------ Rapport de progression (F-SUI-02, 03, 05)

    @GetMapping("/api/v1/players/{playerId}/progress")
    @Transactional(readOnly = true)
    public ProgressReport progress(@PathVariable UUID playerId) {
        Player p = readable(playerId);
        Team team = p.getTeam();
        Writer w = writer(team);
        ProfileCodes.Rating r = codes.rating(team);
        Map<String, Map<String, String>> cats = codes.skillsByCategory(team);
        Map<String, String> catLabels = codes.categoryLabels(team);
        Map<String, String> labels = codes.skills(team);
        List<Evaluation> evals = evaluations.findForPlayer(playerId);
        Map<String, ProgressAnalysis.SkillState> states = ProgressAnalysis.states(new ArrayList<>(labels.keySet()), evals);

        List<CategoryView> categories = new ArrayList<>();
        for (var c : cats.entrySet()) {
            List<SkillView> skills = c.getValue().entrySet().stream().map(s -> {
                ProgressAnalysis.SkillState st = states.get(s.getKey());
                return new SkillView(s.getKey(), s.getValue(), st.current(), st.previous(), st.delta(), st.currentDate());
            }).toList();
            categories.add(new CategoryView(c.getKey(), catLabels.get(c.getKey()),
                    avg(skills.stream().map(SkillView::current).filter(Objects::nonNull).toList()),
                    avg(skills.stream().map(s -> s.previous() != null ? s.previous() : s.current()).filter(Objects::nonNull).toList()), skills));
        }
        Map<String, String> categoryOf = new HashMap<>();
        cats.forEach((c, skills) -> skills.keySet().forEach(s -> categoryOf.put(s, c)));
        List<ProgressAnalysis.Weakness> weak = ProgressAnalysis.weaknesses(states, r.threshold());
        List<WeaknessView> weakViews = weak.stream().map(x -> new WeaknessView(x.skill(), labels.get(x.skill()), catLabels.get(categoryOf.get(x.skill())),
                x.current(), x.previous(), x.reasons())).toList();

        // Exercices recommandés (F-SUI-05) : réservés à l'encadrement et au joueur concerné, avec l'état d'assignation
        Set<UUID> assigned = new java.util.HashSet<>();
        for (ExerciseAssignment a : assignments.findForPlayer(playerId)) {
            if (a.getStatus() == ExerciseAssignment.Status.ASSIGNED) assigned.add(a.getExercise().getId());
        }
        List<ProgressAnalysis.Candidate> candidates = exercises.findForTeam(team.getId()).stream().filter(x -> !x.isDeleted())
                .map(x -> new ProgressAnalysis.Candidate(x, x.content().skills())).toList();
        List<RecommendationView> recs = ProgressAnalysis.recommend(weak, candidates, r.threshold(), 6).stream().map(rec -> {
            Exercise x = (Exercise) rec.exercise();
            Exercise.Content c = x.content();
            return new RecommendationView(x.getId(), c.name(), c.objective(), c.durationMin(), c.difficulty(), rec.matchedSkills(),
                    rec.matchedSkills().stream().map(labels::get).toList(), rec.score(), assigned.contains(x.getId()));
        }).toList();

        Double overall = ProgressAnalysis.overall(states);
        Double prev = ProgressAnalysis.previousOverall(states);
        return new ProgressReport(playerId, new Rating(r.min(), r.max(), r.threshold()), evals.size(),
                evals.isEmpty() ? null : evals.getLast().getDate(), round(overall), overall == null || prev == null ? null : round(overall - prev),
                categories, ProgressAnalysis.series(cats, evals), weakViews, recs,
                objectiveViews(objectives.findForPlayer(playerId), states, evals, labels, r), w.any(), w.allowed() != null,
                List.copyOf(codes.physicalSkills(team)));
    }

    // ------------------------------------------------------------------ Objectifs (F-SUI-04)

    @GetMapping("/api/v1/players/{playerId}/objectives")
    @Transactional(readOnly = true)
    public List<ObjectiveView> objectives(@PathVariable UUID playerId) {
        Player p = readable(playerId);
        List<Evaluation> evals = evaluations.findForPlayer(playerId);
        Map<String, String> labels = codes.skills(p.getTeam());
        return objectiveViews(objectives.findForPlayer(playerId), ProgressAnalysis.states(new ArrayList<>(labels.keySet()), evals), evals, labels,
                codes.rating(p.getTeam()));
    }

    @PostMapping("/api/v1/players/{playerId}/objectives")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public ObjectiveView createObjective(@PathVariable UUID playerId, @Valid @RequestBody ObjectiveRequest body) {
        CurrentUser me = CurrentUser.get();
        Player p = existing(playerId);
        requireWriter(p.getTeam(), me, "player=" + playerId + " objective");
        PlayerObjective o = service.createObjective(p, content(body), me.id());
        return objectiveView(o, p);
    }

    @PutMapping("/api/v1/objectives/{id}")
    @Transactional
    public ObjectiveView updateObjective(@PathVariable UUID id, @Valid @RequestBody ObjectiveRequest body) {
        CurrentUser me = CurrentUser.get();
        PlayerObjective o = objective(id);
        Player p = existing(o.getPlayerId());
        requireWriter(p.getTeam(), me, "objective=" + id);
        service.updateObjective(o, p.getTeam(), body.version(), content(body), body.status(), me.id());
        objectives.flush();
        return objectiveView(o, p);
    }

    @DeleteMapping("/api/v1/objectives/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void deleteObjective(@PathVariable UUID id) {
        CurrentUser me = CurrentUser.get();
        PlayerObjective o = objective(id);
        requireWriter(existing(o.getPlayerId()).getTeam(), me, "objective=" + id);
        o.delete(service.now());
    }

    // ------------------------------------------------------------------ Vue d'équipe

    @GetMapping("/api/v1/teams/{teamId}/progress")
    @Transactional(readOnly = true)
    public TeamProgress team(@PathVariable UUID teamId) {
        access.require(CurrentUser.get(), teamId, Permission.ROSTER_READ);
        Team team = teams.findById(teamId).orElseThrow(() -> ApiException.notFound("TEAM_NOT_FOUND"));
        ProfileCodes.Rating r = codes.rating(team);
        List<String> skillOrder = new ArrayList<>(codes.skills(team).keySet());
        Map<UUID, List<Evaluation>> byPlayer = new LinkedHashMap<>();
        for (Evaluation e : evaluations.findForTeam(teamId)) byPlayer.computeIfAbsent(e.getPlayerId(), k -> new ArrayList<>()).add(e);
        Map<UUID, List<PlayerObjective>> objs = new HashMap<>();
        for (PlayerObjective o : objectives.findForTeam(teamId)) objs.computeIfAbsent(o.getPlayerId(), k -> new ArrayList<>()).add(o);
        LocalDate today = service.today();
        List<PlayerOverview> rows = new ArrayList<>();
        List<Player> roster = players.findByTeamIdAndDeletedAtIsNullOrderByJerseyNumberAsc(teamId);
        for (Player p : roster) {
            List<Evaluation> evals = byPlayer.getOrDefault(p.getId(), List.of());
            var states = ProgressAnalysis.states(skillOrder, evals);
            Double overall = ProgressAnalysis.overall(states);
            Double prev = ProgressAnalysis.previousOverall(states);
            List<PlayerObjective> mine = objs.getOrDefault(p.getId(), List.of());
            int open = (int) mine.stream().filter(o -> o.getStatus() == PlayerObjective.Status.OPEN).count();
            int overdue = (int) mine.stream().filter(o -> o.getStatus() == PlayerObjective.Status.OPEN && o.getDueDate() != null && o.getDueDate().isBefore(today)).count();
            rows.add(new PlayerOverview(p.getId(), p.getFirstName(), p.getLastName(), p.getJerseyNumber(), evals.isEmpty() ? null : evals.getLast().getDate(),
                    round(overall), overall == null || prev == null ? null : round(overall - prev),
                    ProgressAnalysis.weaknesses(states, r.threshold()).size(), open, overdue));
        }
        return new TeamProgress(new Rating(r.min(), r.max(), r.threshold()), rows, ProgressAnalysis.teamWeekly(byPlayer, today, 8),
                service.latestEvaluations(teamId, roster, skillOrder, 5));
    }

    // ------------------------------------------------------------------ Outils

    /** Droit de notation de l'appelant : toutes les compétences, les seules compétences physiques, ou aucune. */
    private record Writer(boolean all, Set<String> physical) {
        boolean any() { return all || physical != null; }
        Set<String> allowed() { return all ? null : physical; }
        boolean canEdit(Evaluation e) { return all || (physical != null && physical.containsAll(e.getScores().keySet())); }
    }

    private Writer writer(Team team) {
        TeamAccess.Access a = access.of(CurrentUser.get(), team.getId());
        if (a.allows(Permission.EVALUATIONS_WRITE)) return new Writer(true, null);
        if (a.allows(Permission.PHYSICAL_EVALUATIONS_WRITE)) return new Writer(false, codes.physicalSkills(team));
        return new Writer(false, null);
    }

    private Writer requireWriter(Team team, CurrentUser me, String detail) {
        Writer w = writer(team);
        if (!w.any()) access.denied(me, detail);
        return w;
    }

    private Player existing(UUID playerId) {
        return players.findByIdAndDeletedAtIsNull(playerId).orElseThrow(() -> ApiException.notFound("PLAYER_NOT_FOUND"));
    }

    /** R-05 : un joueur ne lit que ses propres évaluations ; tout autre accès est refusé et journalisé. */
    private Player readable(UUID playerId) {
        CurrentUser me = CurrentUser.get();
        Player p = existing(playerId);
        if (!access.of(me, p.getTeam().getId()).canReadPlayer(p.getId())) access.denied(me, "player=" + playerId + " progress");
        return p;
    }

    private Evaluation evaluation(UUID id) {
        return evaluations.findById(id).filter(e -> !e.isDeleted()).orElseThrow(() -> ApiException.notFound("EVALUATION_NOT_FOUND"));
    }

    private PlayerObjective objective(UUID id) {
        return objectives.findById(id).filter(o -> !o.isDeleted()).orElseThrow(() -> ApiException.notFound("OBJECTIVE_NOT_FOUND"));
    }

    private EvaluationView view(Evaluation e, Writer w) {
        String evaluator = e.getEvaluatorId() == null ? null : users.findById(e.getEvaluatorId()).map(u -> u.getDisplayName()).orElse(null);
        return new EvaluationView(e.getId(), e.getPlayerId(), e.getDate(), evaluator, e.getNotes(), new LinkedHashMap<>(e.getScores()),
                round(avg(List.copyOf(e.getScores().values()))), e.getVersion(), w.canEdit(e));
    }

    private static PlayerObjective.Content content(ObjectiveRequest b) {
        return new PlayerObjective.Content(b.title(), b.description(), b.skillCode() == null || b.skillCode().isBlank() ? null : b.skillCode(),
                b.targetValue(), b.dueDate());
    }

    private ObjectiveView objectiveView(PlayerObjective o, Player p) {
        List<Evaluation> evals = evaluations.findForPlayer(p.getId());
        Map<String, String> labels = codes.skills(p.getTeam());
        return objectiveViews(List.of(o), ProgressAnalysis.states(new ArrayList<>(labels.keySet()), evals), evals, labels, codes.rating(p.getTeam())).getFirst();
    }

    private List<ObjectiveView> objectiveViews(List<PlayerObjective> list, Map<String, ProgressAnalysis.SkillState> states, List<Evaluation> evals,
                                               Map<String, String> labels, ProfileCodes.Rating r) {
        LocalDate today = service.today();
        return list.stream().map(o -> {
            Integer current = o.getSkillCode() == null ? null : states.get(o.getSkillCode()) == null ? null : states.get(o.getSkillCode()).current();
            // note au moment où l'objectif a été fixé : dernière note saisie avant sa création, sinon la première connue
            Integer start = null;
            Integer first = null;
            if (o.getSkillCode() != null) {
                for (Evaluation e : evals) {
                    Integer v = e.getScores().get(o.getSkillCode());
                    if (v == null) continue;
                    if (first == null) first = v;
                    if (!e.getCreatedAt().isAfter(o.getCreatedAt())) start = v;
                }
            }
            if (start == null) start = first;
            boolean reached = current != null && o.getTargetValue() != null && current >= o.getTargetValue();
            return new ObjectiveView(o.getId(), o.getTitle(), o.getDescription(), o.getSkillCode(), o.getSkillCode() == null ? null : labels.get(o.getSkillCode()),
                    o.getTargetValue(), current, ProgressAnalysis.objectiveProgress(start, current, o.getTargetValue(), r.min()), reached, o.getDueDate(),
                    o.getStatus() == PlayerObjective.Status.OPEN && o.getDueDate() != null && o.getDueDate().isBefore(today), o.getStatus(), o.getVersion());
        }).toList();
    }

    private static Double avg(List<Integer> v) {
        return v.isEmpty() ? null : round(v.stream().mapToInt(Integer::intValue).average().orElse(0));
    }

    private static Double round(Double v) {
        return v == null ? null : Math.round(v * 10) / 10.0;
    }
}
