package com.basketverse.backend.training;

import com.basketverse.backend.common.ApiException;
import com.basketverse.backend.common.CurrentUser;
import com.basketverse.backend.player.Player;
import com.basketverse.backend.player.PlayerRepository;
import com.basketverse.backend.sport.ProfileCodes;
import com.basketverse.backend.team.Permission;
import com.basketverse.backend.team.Team;
import com.basketverse.backend.team.TeamAccess;
import com.basketverse.backend.team.TeamRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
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
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Entraînements (F-ENT-01 à 04). Lecture : membres de l'équipe (TEAM_READ) ; écriture : SESSIONS_WRITE
 * (entraîneurs, préparateur physique). Un joueur ne voit que ses propres assignations et peut les marquer réalisées.
 */
@RestController
public class TrainingController {

    // ------------------------------------------------------------------ Contrats

    public record ExerciseRequest(
            @NotBlank @Size(max = 120) String name, @Size(max = 2000) String description, @Size(max = 1000) String objective,
            @NotNull @Min(1) @Max(240) Integer durationMin, @Min(1) @Max(60) Integer playersMin, @Min(1) @Max(60) Integer playersMax,
            @NotNull @Min(1) @Max(5) Integer difficulty, @Size(max = 2000) String instructions, @Size(max = 1000) String successCriteria,
            UUID tacticSystemId, UUID mediaId, @Size(max = 30) List<@NotBlank String> skills, @Size(max = 30) List<@NotBlank String> equipment) {

        Exercise.Content content() {
            return new Exercise.Content(name.trim(), blank(description), blank(objective), durationMin, playersMin, playersMax, difficulty,
                    blank(instructions), blank(successCriteria), tacticSystemId, mediaId,
                    new LinkedHashSet<>(skills == null ? List.of() : skills), new LinkedHashSet<>(equipment == null ? List.of() : equipment));
        }
    }

    public record ExerciseView(UUID id, UUID teamId, String name, String description, String objective, int durationMin, Integer playersMin,
                               Integer playersMax, int difficulty, String instructions, String successCriteria, UUID tacticSystemId,
                               UUID mediaId, List<String> skills, List<String> equipment, Instant updatedAt) {}

    public record BlockDto(@NotBlank @Size(max = 40) String phaseCode, UUID exerciseId, @Size(max = 120) String title,
                           @NotNull @Min(1) @Max(240) Integer durationMin, @Size(max = 500) String notes) {}

    public record SessionRequest(@NotNull LocalDate date, LocalTime startTime, @NotBlank @Size(max = 120) String title,
                                 @Size(max = 120) String place, @Size(max = 1000) String notes, UUID programId, Integer version,
                                 @NotNull @Size(max = 40) List<@Valid @NotNull BlockDto> blocks) {

        TrainingSession.Header header() {
            return new TrainingSession.Header(date, startTime, title.trim(), blank(place), blank(notes), programId);
        }

        List<SessionBlock.Content> contents() {
            return blocks.stream().map(b -> new SessionBlock.Content(b.phaseCode(), b.exerciseId(), blank(b.title()), b.durationMin(), blank(b.notes()))).toList();
        }
    }

    public record BlockView(String phaseCode, UUID exerciseId, String exerciseName, String title, int durationMin, String notes) {}

    public record PhaseTotal(String phaseCode, String label, int minutes) {}

    public record SessionView(UUID id, UUID teamId, LocalDate date, LocalTime startTime, String title, String place, String notes,
                              UUID programId, int version, int totalMinutes, List<PhaseTotal> phases, List<BlockView> blocks,
                              boolean editable) {}

    public record DuplicateSessionRequest(@NotNull LocalDate date) {}

    public record ProgramRequest(@NotBlank @Size(max = 120) String name, @NotNull LocalDate weekStart, @Size(max = 1000) String goals) {}

    public record ProgramView(UUID id, String name, LocalDate weekStart, LocalDate weekEnd, String goals, int sessionCount, int totalMinutes) {}

    public record AssignRequest(@NotNull UUID exerciseId, @NotEmpty @Size(max = 30) List<@NotNull UUID> playerIds, LocalDate dueDate,
                                @Size(max = 500) String note) {}

    public record StatusRequest(@NotNull Boolean done, @Size(max = 500) String feedback) {}

    public record AssignmentView(UUID id, UUID playerId, String playerName, ExerciseView exercise, LocalDate dueDate, String note,
                                 String status, Instant assignedAt, Instant completedAt, String playerFeedback, boolean overdue) {}

    // ------------------------------------------------------------------

    private final ExerciseRepository exercises;
    private final TrainingSessionRepository sessions;
    private final TrainingProgramRepository programs;
    private final ExerciseAssignmentRepository assignments;
    private final PlayerRepository players;
    private final TeamRepository teams;
    private final TrainingService service;
    private final ProfileCodes codes;
    private final TeamAccess access;

    public TrainingController(ExerciseRepository exercises, TrainingSessionRepository sessions, TrainingProgramRepository programs,
                              ExerciseAssignmentRepository assignments, PlayerRepository players, TeamRepository teams,
                              TrainingService service, ProfileCodes codes, TeamAccess access) {
        this.exercises = exercises;
        this.sessions = sessions;
        this.programs = programs;
        this.assignments = assignments;
        this.players = players;
        this.teams = teams;
        this.service = service;
        this.codes = codes;
        this.access = access;
    }

    // ------------------------------------------------------------------ Exercices

    @GetMapping("/api/v1/teams/{teamId}/exercises")
    @Transactional(readOnly = true)
    public List<ExerciseView> listExercises(@PathVariable UUID teamId) {
        access.require(CurrentUser.get(), teamId, Permission.TEAM_READ);
        return exercises.findForTeam(teamId).stream().map(TrainingController::view).toList();
    }

    @PostMapping("/api/v1/teams/{teamId}/exercises")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public ExerciseView createExercise(@PathVariable UUID teamId, @Valid @RequestBody ExerciseRequest body) {
        CurrentUser me = CurrentUser.get();
        access.require(me, teamId, Permission.SESSIONS_WRITE);
        return view(service.createExercise(team(teamId), body.content(), me.id()));
    }

    @GetMapping("/api/v1/exercises/{id}")
    @Transactional(readOnly = true)
    public ExerciseView exercise(@PathVariable UUID id) {
        Exercise e = findExercise(id);
        access.require(CurrentUser.get(), e.getTeamId(), Permission.TEAM_READ);
        return view(e);
    }

    @PutMapping("/api/v1/exercises/{id}")
    @Transactional
    public ExerciseView updateExercise(@PathVariable UUID id, @Valid @RequestBody ExerciseRequest body) {
        CurrentUser me = CurrentUser.get();
        Exercise e = findExercise(id);
        access.require(me, e.getTeamId(), Permission.SESSIONS_WRITE);
        service.updateExercise(e, body.content(), me.id());
        return view(e);
    }

    @DeleteMapping("/api/v1/exercises/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void deleteExercise(@PathVariable UUID id) {
        CurrentUser me = CurrentUser.get();
        Exercise e = findExercise(id);
        access.require(me, e.getTeamId(), Permission.SESSIONS_WRITE);
        service.deleteExercise(e, me.id());
    }

    // ------------------------------------------------------------------ Séances et calendrier

    /** Calendrier : séances entre deux dates (par défaut, de la semaine dernière à dans huit semaines). */
    @GetMapping("/api/v1/teams/{teamId}/sessions")
    @Transactional(readOnly = true)
    public List<SessionView> listSessions(@PathVariable UUID teamId, @RequestParam(required = false) LocalDate from,
                                          @RequestParam(required = false) LocalDate to) {
        TeamAccess.Access a = access.require(CurrentUser.get(), teamId, Permission.TEAM_READ);
        LocalDate f = from != null ? from : service.today().minusDays(7);
        LocalDate t = to != null ? to : service.today().plusWeeks(8);
        if (t.isBefore(f) || f.plusDays(400).isBefore(t)) throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Période de 400 jours au plus");
        Team team = team(teamId);
        return sessions.findBetween(teamId, f, t).stream().map(s -> view(s, team, a.allows(Permission.SESSIONS_WRITE))).toList();
    }

    @PostMapping("/api/v1/teams/{teamId}/sessions")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public SessionView createSession(@PathVariable UUID teamId, @Valid @RequestBody SessionRequest body) {
        CurrentUser me = CurrentUser.get();
        access.require(me, teamId, Permission.SESSIONS_WRITE);
        Team team = team(teamId);
        TrainingSession s = service.saveSession(new TrainingSession(team, me.id(), service.now()), body.header(), body.contents(), me.id(), true);
        return view(s, team, true);
    }

    @GetMapping("/api/v1/sessions/{id}")
    @Transactional(readOnly = true)
    public SessionView session(@PathVariable UUID id) {
        TrainingSession s = findSession(id);
        TeamAccess.Access a = access.require(CurrentUser.get(), s.getTeamId(), Permission.TEAM_READ);
        return view(s, s.getTeam(), a.allows(Permission.SESSIONS_WRITE));
    }

    @PutMapping("/api/v1/sessions/{id}")
    @Transactional
    public SessionView updateSession(@PathVariable UUID id, @Valid @RequestBody SessionRequest body) {
        CurrentUser me = CurrentUser.get();
        TrainingSession s = findSession(id);
        access.require(me, s.getTeamId(), Permission.SESSIONS_WRITE);
        if (body.version() == null) throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "version : obligatoire en modification");
        if (body.version() != s.getVersion()) {
            throw new ApiException(HttpStatus.CONFLICT, "STALE_VERSION", "Cette séance a été modifiée entre-temps. Rechargez-la avant d'enregistrer.");
        }
        service.saveSession(s, body.header(), body.contents(), me.id(), false);
        sessions.flush();
        return view(s, s.getTeam(), true);
    }

    @PostMapping("/api/v1/sessions/{id}/duplicate")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public SessionView duplicateSession(@PathVariable UUID id, @Valid @RequestBody DuplicateSessionRequest body) {
        CurrentUser me = CurrentUser.get();
        TrainingSession src = findSession(id);
        access.require(me, src.getTeamId(), Permission.SESSIONS_WRITE);
        TrainingSession.Header h = new TrainingSession.Header(body.date(), src.getStartTime(), src.getTitle(), src.getPlace(), src.getNotes(), null);
        TrainingSession copy = service.saveSession(new TrainingSession(src.getTeam(), me.id(), service.now()), h,
                src.getBlocks().stream().map(SessionBlock::content).toList(), me.id(), true);
        return view(copy, src.getTeam(), true);
    }

    @DeleteMapping("/api/v1/sessions/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void deleteSession(@PathVariable UUID id) {
        TrainingSession s = findSession(id);
        access.require(CurrentUser.get(), s.getTeamId(), Permission.SESSIONS_WRITE);
        s.delete(service.now());
    }

    // ------------------------------------------------------------------ Programmes hebdomadaires

    @GetMapping("/api/v1/teams/{teamId}/programs")
    @Transactional(readOnly = true)
    public List<ProgramView> listPrograms(@PathVariable UUID teamId) {
        access.require(CurrentUser.get(), teamId, Permission.TEAM_READ);
        return programs.findForTeam(teamId).stream().map(p -> view(p, teamId)).toList();
    }

    @PostMapping("/api/v1/teams/{teamId}/programs")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public ProgramView createProgram(@PathVariable UUID teamId, @Valid @RequestBody ProgramRequest body) {
        access.require(CurrentUser.get(), teamId, Permission.SESSIONS_WRITE);
        TrainingProgram p = new TrainingProgram(team(teamId), body.name().trim(), TrainingService.monday(body.weekStart()), blank(body.goals()), service.now());
        programs.save(p);
        return view(p, teamId);
    }

    @PutMapping("/api/v1/programs/{id}")
    @Transactional
    public ProgramView updateProgram(@PathVariable UUID id, @Valid @RequestBody ProgramRequest body) {
        TrainingProgram p = findProgram(id);
        access.require(CurrentUser.get(), p.getTeamId(), Permission.SESSIONS_WRITE);
        p.update(body.name().trim(), TrainingService.monday(body.weekStart()), blank(body.goals()));
        return view(p, p.getTeamId());
    }

    @DeleteMapping("/api/v1/programs/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void deleteProgram(@PathVariable UUID id) {
        TrainingProgram p = findProgram(id);
        access.require(CurrentUser.get(), p.getTeamId(), Permission.SESSIONS_WRITE);
        p.delete(service.now());
    }

    // ------------------------------------------------------------------ Assignations (F-ENT-04)

    /** Encadrement : toutes les assignations de l'équipe. Joueur : les siennes uniquement (R-05). */
    @GetMapping("/api/v1/teams/{teamId}/assignments")
    @Transactional(readOnly = true)
    public List<AssignmentView> listAssignments(@PathVariable UUID teamId) {
        TeamAccess.Access a = access.require(CurrentUser.get(), teamId, Permission.TEAM_READ);
        List<ExerciseAssignment> list;
        if (a.allows(Permission.ROSTER_READ)) list = assignments.findForTeam(teamId);
        else if (a.ownPlayerId() != null) list = assignments.findForPlayer(a.ownPlayerId());
        else list = List.of();
        return views(list);
    }

    @PostMapping("/api/v1/teams/{teamId}/assignments")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public List<AssignmentView> assign(@PathVariable UUID teamId, @Valid @RequestBody AssignRequest body) {
        CurrentUser me = CurrentUser.get();
        access.require(me, teamId, Permission.SESSIONS_WRITE);
        Exercise e = findExercise(body.exerciseId());
        if (!e.getTeamId().equals(teamId)) throw ApiException.notFound("EXERCISE_NOT_FOUND");
        return views(service.assign(e, body.playerIds(), body.dueDate(), blank(body.note()), me.id()));
    }

    /** Suivi de réalisation : le joueur concerné ou l'encadrement. */
    @PutMapping("/api/v1/assignments/{id}/status")
    @Transactional
    public AssignmentView status(@PathVariable UUID id, @Valid @RequestBody StatusRequest body) {
        CurrentUser me = CurrentUser.get();
        ExerciseAssignment x = findAssignment(id);
        TeamAccess.Access a = access.require(me, x.getExercise().getTeamId(), Permission.TEAM_READ);
        boolean own = x.getPlayerId().equals(a.ownPlayerId());
        if (!own && !a.allows(Permission.SESSIONS_WRITE)) access.denied(me, "assignment=" + id);
        x.complete(body.done(), blank(body.feedback()), service.now());
        return views(List.of(x)).getFirst();
    }

    @DeleteMapping("/api/v1/assignments/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void unassign(@PathVariable UUID id) {
        ExerciseAssignment x = findAssignment(id);
        access.require(CurrentUser.get(), x.getExercise().getTeamId(), Permission.SESSIONS_WRITE);
        x.delete(service.now());
    }

    // ------------------------------------------------------------------ Outils

    private Team team(UUID id) {
        return teams.findById(id).filter(t -> !t.isDeleted()).orElseThrow(() -> ApiException.notFound("TEAM_NOT_FOUND"));
    }

    private Exercise findExercise(UUID id) {
        return exercises.findById(id).filter(e -> !e.isDeleted()).orElseThrow(() -> ApiException.notFound("EXERCISE_NOT_FOUND"));
    }

    private TrainingSession findSession(UUID id) {
        return sessions.findById(id).filter(s -> !s.isDeleted()).orElseThrow(() -> ApiException.notFound("SESSION_NOT_FOUND"));
    }

    private TrainingProgram findProgram(UUID id) {
        return programs.findById(id).filter(p -> !p.isDeleted()).orElseThrow(() -> ApiException.notFound("PROGRAM_NOT_FOUND"));
    }

    private ExerciseAssignment findAssignment(UUID id) {
        return assignments.findById(id).filter(a -> !a.isDeleted()).orElseThrow(() -> ApiException.notFound("ASSIGNMENT_NOT_FOUND"));
    }

    static ExerciseView view(Exercise e) {
        Exercise.Content c = e.content();
        return new ExerciseView(e.getId(), e.getTeamId(), c.name(), c.description(), c.objective(), c.durationMin(), c.playersMin(),
                c.playersMax(), c.difficulty(), c.instructions(), c.successCriteria(), c.tacticSystemId(), c.mediaId(),
                c.skills().stream().sorted().toList(), c.equipment().stream().sorted().toList(), e.getUpdatedAt());
    }

    SessionView view(TrainingSession s, Team team, boolean editable) {
        Map<String, String> labels = codes.sessionPhases(team);
        Map<UUID, String> names = new HashMap<>();
        Map<String, Integer> perPhase = new LinkedHashMap<>();
        for (String code : labels.keySet()) perPhase.put(code, 0);
        List<BlockView> blocks = new ArrayList<>();
        for (SessionBlock b : s.getBlocks()) {
            SessionBlock.Content c = b.content();
            String name = c.exerciseId() == null ? null
                    : names.computeIfAbsent(c.exerciseId(), k -> exercises.findById(k).map(x -> x.content().name() + (x.isDeleted() ? " (supprimé)" : "")).orElse("?"));
            blocks.add(new BlockView(c.phaseCode(), c.exerciseId(), name, c.title(), c.durationMin(), c.notes()));
            perPhase.merge(c.phaseCode(), c.durationMin(), Integer::sum);
        }
        List<PhaseTotal> phases = perPhase.entrySet().stream().filter(en -> en.getValue() > 0)
                .map(en -> new PhaseTotal(en.getKey(), labels.getOrDefault(en.getKey(), en.getKey()), en.getValue())).toList();
        return new SessionView(s.getId(), s.getTeamId(), s.getDate(), s.getStartTime(), s.getTitle(), s.getPlace(), s.getNotes(),
                s.getProgramId(), s.getVersion(), s.totalMinutes(), phases, blocks, editable);
    }

    private ProgramView view(TrainingProgram p, UUID teamId) {
        LocalDate end = p.getWeekStart().plusDays(6);
        List<TrainingSession> week = sessions.findBetween(teamId, p.getWeekStart(), end);
        return new ProgramView(p.getId(), p.getName(), p.getWeekStart(), end, p.getGoals(), week.size(),
                week.stream().mapToInt(TrainingSession::totalMinutes).sum());
    }

    private List<AssignmentView> views(List<ExerciseAssignment> list) {
        LocalDate today = service.today();
        Map<UUID, String> names = new HashMap<>();
        return list.stream().map(x -> new AssignmentView(x.getId(), x.getPlayerId(),
                names.computeIfAbsent(x.getPlayerId(), k -> players.findById(k).map(TrainingController::name).orElse("?")),
                view(x.getExercise()), x.getDueDate(), x.getNote(), x.getStatus().name(), x.getAssignedAt(), x.getCompletedAt(),
                x.getPlayerFeedback(), x.getStatus() == ExerciseAssignment.Status.ASSIGNED && x.getDueDate() != null && x.getDueDate().isBefore(today)))
                .toList();
    }

    private static String name(Player p) {
        return p.getFirstName() + " " + p.getLastName();
    }

    private static String blank(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
