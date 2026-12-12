package com.basketverse.backend.training;

import com.basketverse.backend.audit.AuditService;
import com.basketverse.backend.common.ApiException;
import com.basketverse.backend.player.PlayerRepository;
import com.basketverse.backend.sport.ProfileCodes;
import com.basketverse.backend.tactic.TacticSystemRepository;
import com.basketverse.backend.team.Team;
import com.basketverse.backend.video.MediaRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** Règles du module Entraînements (F-ENT-01 à 04) : codes du profil, liens vers systèmes et vidéos, durées calculées. */
@Service
public class TrainingService {

    /** Durée maximale d'une séance (10 h) : au-delà, c'est une erreur de saisie. */
    public static final int MAX_SESSION_MINUTES = 600;

    private final ExerciseRepository exercises;
    private final TrainingSessionRepository sessions;
    private final TrainingProgramRepository programs;
    private final ExerciseAssignmentRepository assignments;
    private final TacticSystemRepository tactics;
    private final MediaRepository media;
    private final PlayerRepository players;
    private final ProfileCodes codes;
    private final AuditService audit;
    private final Clock clock = Clock.systemUTC();

    public TrainingService(ExerciseRepository exercises, TrainingSessionRepository sessions, TrainingProgramRepository programs,
                           ExerciseAssignmentRepository assignments, TacticSystemRepository tactics, MediaRepository media,
                           PlayerRepository players, ProfileCodes codes, AuditService audit) {
        this.exercises = exercises;
        this.sessions = sessions;
        this.programs = programs;
        this.assignments = assignments;
        this.tactics = tactics;
        this.media = media;
        this.players = players;
        this.codes = codes;
        this.audit = audit;
    }

    public Instant now() { return Instant.now(clock); }

    public LocalDate today() { return LocalDate.now(clock); }

    // ------------------------------------------------------------------ Exercices (F-ENT-02, F-ENT-03)

    public Exercise.Content checkExercise(Team team, Exercise.Content c) {
        Map<String, String> skillCodes = codes.skills(team);
        Map<String, String> equipmentCodes = codes.equipment(team);
        for (String s : c.skills()) if (!skillCodes.containsKey(s)) invalid("INVALID_EXERCISE", "Compétence inconnue du profil : " + s);
        for (String e : c.equipment()) if (!equipmentCodes.containsKey(e)) invalid("INVALID_EXERCISE", "Matériel inconnu du profil : " + e);
        if (c.playersMin() != null && c.playersMax() != null && c.playersMax() < c.playersMin()) {
            invalid("INVALID_EXERCISE", "Le nombre maximal de joueurs est inférieur au minimum");
        }
        if (c.tacticSystemId() != null) {
            var t = tactics.findById(c.tacticSystemId()).filter(x -> !x.isDeleted()).orElse(null);
            if (t == null || (!t.isLibrary() && !team.getId().equals(t.getTeamId()))) invalid("INVALID_EXERCISE", "Schéma tactique introuvable dans l'équipe");
        }
        if (c.mediaId() != null) {
            var m = media.findById(c.mediaId()).filter(x -> !x.isDeleted()).orElse(null);
            if (m == null || !team.getId().equals(m.getTeamId())) invalid("INVALID_EXERCISE", "Vidéo introuvable dans l'équipe");
        }
        return c;
    }

    public Exercise createExercise(Team team, Exercise.Content c, UUID userId) {
        Exercise e = new Exercise(team, checkExercise(team, c), userId, now());
        exercises.save(e);
        audit.record(userId, "EXERCISE_CREATED", null, "exercise=" + e.getId());
        return e;
    }

    public void updateExercise(Exercise e, Exercise.Content c, UUID userId) {
        e.apply(checkExercise(e.getTeam(), c), now());
        audit.record(userId, "EXERCISE_UPDATED", null, "exercise=" + e.getId());
    }

    public void deleteExercise(Exercise e, UUID userId) {
        if (sessions.usesExercise(e.getId())) {
            throw new ApiException(HttpStatus.CONFLICT, "EXERCISE_IN_USE", "Cet exercice figure dans une séance : retirez-le d'abord de la séance");
        }
        e.delete(now());
        for (ExerciseAssignment a : assignments.findForTeam(e.getTeamId())) {
            if (a.getExercise().getId().equals(e.getId())) a.delete(now());
        }
        audit.record(userId, "EXERCISE_DELETED", null, "exercise=" + e.getId());
    }

    // ------------------------------------------------------------------ Séances (F-ENT-01, F-ENT-03)

    /**
     * Blocs vérifiés et rangés dans l'ordre des phases du profil (échauffement d'abord, retour au calme à la fin) ;
     * l'ordre choisi est conservé à l'intérieur d'une phase.
     */
    public List<SessionBlock.Content> checkBlocks(Team team, List<SessionBlock.Content> blocks) {
        List<String> order = codes.phaseOrder(team);
        int total = 0;
        for (SessionBlock.Content b : blocks) {
            if (!order.contains(b.phaseCode())) invalid("INVALID_SESSION", "Phase inconnue du profil : " + b.phaseCode());
            if (b.exerciseId() == null && (b.title() == null || b.title().isBlank())) {
                invalid("INVALID_SESSION", "Un bloc sans exercice doit avoir un titre");
            }
            if (b.exerciseId() != null) {
                Exercise e = exercises.findById(b.exerciseId()).filter(x -> !x.isDeleted()).orElse(null);
                if (e == null || !e.getTeamId().equals(team.getId())) invalid("INVALID_SESSION", "Exercice introuvable dans la bibliothèque de l'équipe");
            }
            total += b.durationMin();
        }
        if (total > MAX_SESSION_MINUTES) invalid("INVALID_SESSION", "Séance de plus de " + MAX_SESSION_MINUTES / 60 + " h : vérifiez les durées");
        List<SessionBlock.Content> sorted = new ArrayList<>(blocks);
        sorted.sort(Comparator.comparingInt(b -> order.indexOf(b.phaseCode())));
        return sorted;
    }

    public void checkProgram(Team team, UUID programId) {
        if (programId == null) return;
        var p = programs.findById(programId).filter(x -> !x.isDeleted()).orElse(null);
        if (p == null || !p.getTeamId().equals(team.getId())) invalid("INVALID_SESSION", "Programme introuvable dans l'équipe");
    }

    public TrainingSession saveSession(TrainingSession s, TrainingSession.Header h, List<SessionBlock.Content> blocks, UUID userId, boolean created) {
        checkProgram(s.getTeam(), h.programId());
        s.apply(h, checkBlocks(s.getTeam(), blocks), now());
        if (created) sessions.save(s);
        audit.record(userId, created ? "SESSION_CREATED" : "SESSION_UPDATED", null, "session=" + s.getId());
        return s;
    }

    /** Lundi de la semaine d'une date. */
    public static LocalDate monday(LocalDate d) { return d.with(DayOfWeek.MONDAY); }

    // ------------------------------------------------------------------ Assignations (F-ENT-04)

    public List<ExerciseAssignment> assign(Exercise e, List<UUID> playerIds, LocalDate due, String note, UUID userId) {
        Set<UUID> ids = new LinkedHashSet<>(playerIds);
        List<ExerciseAssignment> out = new ArrayList<>();
        for (UUID pid : ids) {
            var p = players.findById(pid).filter(x -> !x.isDeleted()).orElse(null);
            if (p == null || !p.getTeam().getId().equals(e.getTeamId())) invalid("INVALID_ASSIGNMENT", "Joueur introuvable dans l'équipe");
            ExerciseAssignment a = new ExerciseAssignment(e, pid, userId, due, note, now());
            assignments.save(a);
            out.add(a);
        }
        audit.record(userId, "EXERCISE_ASSIGNED", null, "exercise=" + e.getId() + " players=" + ids.size());
        return out;
    }

    private static void invalid(String code, String message) {
        throw new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, code, message);
    }
}
