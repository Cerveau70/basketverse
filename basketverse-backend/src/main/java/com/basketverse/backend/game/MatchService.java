package com.basketverse.backend.game;

import com.basketverse.backend.audit.AuditService;
import com.basketverse.backend.common.ApiException;
import com.basketverse.backend.rotation.RotationModel.Candidate;
import com.basketverse.backend.rotation.RotationModel.Format;
import com.basketverse.backend.rotation.RotationService;
import com.basketverse.backend.sport.ProfileCodes;
import com.basketverse.backend.stats.StatsCatalog;
import com.basketverse.backend.stats.StatsCatalogs;
import com.basketverse.backend.stats.StatsEngine;
import com.basketverse.backend.tactic.TacticSystemRepository;
import com.basketverse.backend.video.Media;
import com.basketverse.backend.video.MediaRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Règles des matchs (F-MAT-01 à 05), appliquées par le serveur : saisie des événements de statistiques, résultat,
 * temps de jeu, plan de match et objectifs collectifs, vidéo du match. Les statistiques sont toujours recalculées
 * à partir des événements (F-MAT-04).
 */
@Service
public class MatchService {

    /** Plan de match : systèmes offensifs et défensifs du tableau tactique, objectifs collectifs, consignes. */
    public record Plan(List<UUID> offense, List<UUID> defense, List<StatsEngine.Objective> objectives, String notes) {
        public static Plan empty() { return new Plan(List.of(), List.of(), List.of(), null); }
        Plan normalized() {
            return new Plan(offense == null ? List.of() : offense, defense == null ? List.of() : defense,
                    objectives == null ? List.of() : objectives, notes == null || notes.isBlank() ? null : notes.trim());
        }
    }

    private static final TypeReference<Map<UUID, Integer>> MINUTES = new TypeReference<>() {};

    private final GameEventRepository events;
    private final StatsCatalogs catalogs;
    private final RotationService rotations;
    private final ProfileCodes codes;
    private final TacticSystemRepository tactics;
    private final MediaRepository media;
    private final ObjectMapper json;
    private final AuditService audit;

    public MatchService(GameEventRepository events, StatsCatalogs catalogs, RotationService rotations, ProfileCodes codes,
                        TacticSystemRepository tactics, MediaRepository media, ObjectMapper json, AuditService audit) {
        this.events = events;
        this.catalogs = catalogs;
        this.rotations = rotations;
        this.codes = codes;
        this.tactics = tactics;
        this.media = media;
        this.json = json;
        this.audit = audit;
    }

    private static ApiException invalid(String code, String message) {
        return new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, code, message);
    }

    public StatsCatalog catalog(Game g) {
        return catalogs.forSport(g.getTeam().getSportProfile().getCode());
    }

    public static boolean played(Game g) {
        return !g.getDate().isAfter(LocalDate.now());
    }

    private void requirePlayed(Game g) {
        if (!played(g)) throw invalid("GAME_NOT_PLAYED", "Ce match n'a pas encore eu lieu : le résultat et les statistiques se saisissent après la rencontre.");
    }

    // ------------------------------------------------------------------ Événements

    public List<GameEvent> events(Game g) {
        return events.findForGame(g.getId());
    }

    /**
     * Ajoute un événement. Le type doit exister dans le catalogue du sport ; un tir porte sa réussite. Un tir placé
     * sur le terrain est classé par le serveur (2 ou 3 points selon la ligne du catalogue). Joueur de l'équipe,
     * disponible à la date du match (F-EFF-04).
     */
    public GameEvent addEvent(Game g, GameEvent.Content in, UUID userId) {
        requirePlayed(g);
        StatsCatalog c = catalog(g);
        if (c.scoring().isEmpty() && c.counters().isEmpty()) {
            throw invalid("NO_STATISTICS", "Aucun catalogue de statistiques pour ce sport.");
        }
        String type = in.type();
        boolean scoring = c.isScoring(type);
        if (!scoring && !c.isCounter(type)) throw invalid("INVALID_EVENT_TYPE", "Type d'événement inconnu pour ce sport : " + type);
        if (scoring && in.made() == null) throw invalid("INVALID_EVENT", "Indiquez si le tir est réussi ou manqué.");
        if (!scoring && in.made() != null) throw invalid("INVALID_EVENT", "Seul un tir est réussi ou manqué.");
        if ((in.x() == null) != (in.y() == null) || (in.x() != null && (in.x() < 0 || in.x() > 1 || in.y() < 0 || in.y() > 1))) {
            throw invalid("INVALID_POSITION", "Position sur le terrain invalide.");
        }
        if (in.x() != null && !scoring) throw invalid("INVALID_POSITION", "Seul un tir se place sur le terrain.");
        Format f = rotations.format(g);
        if (in.period() != null && (in.period() < 1 || in.period() > f.periods())) {
            throw invalid("INVALID_PERIOD", "Période comprise entre 1 et " + f.periods() + ".");
        }
        if (in.videoT() != null) {
            if (g.getVideoMediaId() == null) throw invalid("NO_GAME_VIDEO", "Associez d'abord une vidéo au match.");
            Media m = media.findById(g.getVideoMediaId()).orElse(null);
            double max = m != null && m.getDurationMs() != null ? m.getDurationMs() / 1000.0 + 0.5 : 86_400;
            if (in.videoT() < 0 || in.videoT() > max) throw invalid("INVALID_VIDEO_TIME", "Temps hors de la vidéo du match.");
        }
        if (in.playerId() != null) {
            Candidate p = rotations.candidates(g).stream().filter(x -> x.id().equals(in.playerId())).findFirst()
                    .orElseThrow(() -> invalid("UNKNOWN_PLAYER", "Joueur inconnu dans l'équipe."));
            if (!p.available()) throw invalid("UNAVAILABLE_PLAYER", p.label() + " était indisponible (" + p.unavailableReason() + ") à la date du match.");
        }
        // Tir placé : la valeur vient de la position, pas du choix de l'utilisateur.
        if (scoring && in.x() != null && c.scoring(type).fieldGoal()) {
            ProfileCodes.FieldSize size = codes.fieldSize(g.getTeam());
            String classified = StatsEngine.classifyShot(c, in.x(), in.y(), size.lengthM(), size.widthM());
            if (classified != null) type = classified;
        }
        GameEvent e = events.save(new GameEvent(g.getId(), new GameEvent.Content(in.playerId(), type, in.made(), in.period(), in.videoT(), in.x(), in.y()),
                userId, Instant.now()));
        return e;
    }

    public void deleteEvent(GameEvent e, UUID userId) {
        e.delete(Instant.now());
    }

    // ------------------------------------------------------------------ Résultat, temps de jeu, plan, vidéo

    public void setResult(Game g, Integer ours, Integer theirs, UUID userId) {
        requirePlayed(g);
        if ((ours == null) != (theirs == null)) throw invalid("INVALID_SCORE", "Saisissez les deux scores.");
        if (ours != null && (ours < 0 || ours > 300 || theirs < 0 || theirs > 300)) throw invalid("INVALID_SCORE", "Score entre 0 et 300.");
        g.setResult(ours, theirs, Instant.now());
        audit.record(userId, "GAME_RESULT", null, "game=" + g.getId() + " score=" + ours + "-" + theirs);
    }

    public Map<UUID, Integer> manualMinutes(Game g) {
        return g.getMinutes() == null ? Map.of() : json.readValue(g.getMinutes(), MINUTES);
    }

    public void setMinutes(Game g, Map<UUID, Integer> minutes, UUID userId) {
        requirePlayed(g);
        Format f = rotations.format(g);
        Set<UUID> known = new HashSet<>();
        rotations.candidates(g).forEach(c -> known.add(c.id()));
        int total = 0;
        Map<UUID, Integer> clean = new LinkedHashMap<>();
        for (Map.Entry<UUID, Integer> e : minutes.entrySet()) {
            if (!known.contains(e.getKey())) throw invalid("UNKNOWN_PLAYER", "Joueur inconnu dans l'équipe.");
            if (e.getValue() == null) continue;
            if (e.getValue() < 0 || e.getValue() > f.slots()) throw invalid("INVALID_MINUTES", "Temps de jeu entre 0 et " + f.slots() + " minutes.");
            total += e.getValue();
            clean.put(e.getKey(), e.getValue());
        }
        if (total > f.slots() * f.lineupSize()) {
            throw invalid("INVALID_MINUTES", "Le total (" + total + " min) dépasse les " + f.slots() * f.lineupSize() + " minutes jouables.");
        }
        g.setMinutes(clean.isEmpty() ? null : json.writeValueAsString(clean), Instant.now());
    }

    /** Temps de jeu : le réalisé de la rotation s'il couvre tout le match (F-ROT-05), sinon la saisie manuelle. */
    public Minutes minutes(Game g) {
        RotationService.Loaded r = rotations.load(g);
        List<List<UUID>> actual = r.doc().actual();
        if (actual.size() == rotations.format(g).slots() && actual.stream().allMatch(l -> l != null)) {
            Map<UUID, Integer> m = new HashMap<>();
            for (List<UUID> l : actual) for (UUID id : l) m.merge(id, 1, Integer::sum);
            return new Minutes("ROTATION", m);
        }
        Map<UUID, Integer> manual = manualMinutes(g);
        return new Minutes(manual.isEmpty() ? "NONE" : "MANUAL", manual);
    }

    public record Minutes(String source, Map<UUID, Integer> byPlayer) {}

    public Plan plan(Game g) {
        return g.getPlan() == null ? Plan.empty() : json.readValue(g.getPlan(), Plan.class).normalized();
    }

    public void setPlan(Game g, Plan raw, UUID userId) {
        Plan p = (raw == null ? Plan.empty() : raw).normalized();
        Set<UUID> teamSystems = new HashSet<>();
        tactics.findForTeam(g.getTeam().getId()).forEach(t -> teamSystems.add(t.getId()));
        for (UUID id : concat(p.offense(), p.defense())) {
            if (!teamSystems.contains(id)) throw invalid("UNKNOWN_SYSTEM", "Système de jeu inconnu dans l'équipe (dupliquez-le d'abord depuis la bibliothèque).");
        }
        if (p.offense().size() > 12 || p.defense().size() > 12) throw invalid("INVALID_PLAN", "12 systèmes au plus par côté.");
        if (p.objectives().size() > 10) throw invalid("INVALID_PLAN", "10 objectifs au plus.");
        Set<String> metrics = catalog(g).metricLabels().keySet();
        for (StatsEngine.Objective o : p.objectives()) {
            if (o == null || o.label() == null || o.label().isBlank() || o.label().length() > 120 || o.comparator() == null
                    || !metrics.contains(o.metric()) || o.target() < 0 || o.target() > 1000) {
                throw invalid("INVALID_OBJECTIVE", "Objectif invalide : un libellé, une statistique du sport, un sens (au moins / au plus) et une cible.");
            }
        }
        if (p.notes() != null && p.notes().length() > 4000) throw invalid("INVALID_PLAN", "Consignes trop longues.");
        g.setPlan(json.writeValueAsString(p), Instant.now());
        audit.record(userId, "GAME_PLAN_UPDATED", null, "game=" + g.getId());
    }

    public void setVideo(Game g, UUID mediaId, UUID userId) {
        if (mediaId != null) {
            Media m = media.findById(mediaId).filter(x -> !x.isDeleted()).orElseThrow(() -> invalid("UNKNOWN_MEDIA", "Vidéo introuvable."));
            if (!m.getTeamId().equals(g.getTeam().getId()) || m.getKind() != Media.Kind.VIDEO) {
                throw invalid("UNKNOWN_MEDIA", "Cette vidéo n'appartient pas à l'équipe.");
            }
        }
        g.setVideoMediaId(mediaId, Instant.now());
        audit.record(userId, "GAME_VIDEO", null, "game=" + g.getId() + " media=" + mediaId);
    }

    // ------------------------------------------------------------------ Calculs

    public static StatsEngine.Event toEvent(GameEvent e) {
        return new StatsEngine.Event(e.getPlayerId(), e.getType(), e.getMade());
    }

    /** Lignes de chaque joueur ayant joué ou eu un événement, plus la ligne d'équipe (événements d'équipe compris). */
    public record Box(List<StatsEngine.Line> players, StatsEngine.Line team) {}

    public static Box box(StatsCatalog c, List<GameEvent> evs, Map<UUID, Integer> minutes) {
        Map<UUID, List<StatsEngine.Event>> byPlayer = new LinkedHashMap<>();
        List<StatsEngine.Event> teamOnly = new ArrayList<>();
        for (GameEvent e : evs) {
            if (e.getPlayerId() == null) teamOnly.add(toEvent(e));
            else byPlayer.computeIfAbsent(e.getPlayerId(), k -> new ArrayList<>()).add(toEvent(e));
        }
        Set<UUID> ids = new java.util.LinkedHashSet<>(byPlayer.keySet());
        minutes.forEach((id, m) -> { if (m != null && m > 0) ids.add(id); });
        List<StatsEngine.Line> lines = new ArrayList<>();
        for (UUID id : ids) lines.add(StatsEngine.line(c, id, minutes.get(id), byPlayer.getOrDefault(id, List.of())));
        List<StatsEngine.Line> all = new ArrayList<>(lines);
        all.add(StatsEngine.line(c, null, null, teamOnly));
        Integer totalMinutes = minutes.isEmpty() ? null : minutes.values().stream().mapToInt(Integer::intValue).sum();
        return new Box(lines, StatsEngine.sum(c, null, totalMinutes, all));
    }

    private static List<UUID> concat(List<UUID> a, List<UUID> b) {
        List<UUID> out = new ArrayList<>(a);
        out.addAll(b);
        return out;
    }
}
