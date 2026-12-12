package com.basketverse.backend.rotation;

import com.basketverse.backend.audit.AuditService;
import com.basketverse.backend.common.ApiException;
import com.basketverse.backend.game.Game;
import com.basketverse.backend.player.Player;
import com.basketverse.backend.player.PlayerPosition;
import com.basketverse.backend.player.PlayerRepository;
import com.basketverse.backend.player.PlayerUnavailability;
import com.basketverse.backend.player.PlayerUnavailabilityRepository;
import com.basketverse.backend.rotation.RotationModel.Candidate;
import com.basketverse.backend.rotation.RotationModel.Combination;
import com.basketverse.backend.rotation.RotationModel.Format;
import com.basketverse.backend.rotation.RotationModel.PositionRule;
import com.basketverse.backend.rotation.RotationModel.Settings;
import com.basketverse.backend.sport.ProfileCodes;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * Règles des rotations, appliquées par le serveur : format lu dans le profil, joueurs disponibles à la date du match
 * (F-EFF-04), validation des contraintes et des plans, enregistrement avec verrouillage optimiste.
 */
@Service
public class RotationService {

    /** Document enregistré : contraintes, cinq prévu et cinq effectif (null = minute pas encore jouée). */
    public record Document(Settings settings, List<List<UUID>> planned, List<List<UUID>> actual) {
        static Document empty() { return new Document(Settings.empty(), List.of(), List.of()); }
    }

    public record Loaded(Document doc, int version, boolean saved, Instant updatedAt) {}

    private static final Map<PlayerUnavailability.Reason, String> REASONS = Map.of(
            PlayerUnavailability.Reason.INJURY, "blessure", PlayerUnavailability.Reason.ILLNESS, "maladie",
            PlayerUnavailability.Reason.SUSPENSION, "suspension", PlayerUnavailability.Reason.PERSONAL, "raison personnelle",
            PlayerUnavailability.Reason.SELECTION, "sélection", PlayerUnavailability.Reason.OTHER, "autre motif");

    private final PlayerRepository players;
    private final PlayerUnavailabilityRepository unavailabilities;
    private final RotationPlanRepository plans;
    private final ProfileCodes codes;
    private final ObjectMapper json;
    private final AuditService audit;

    public RotationService(PlayerRepository players, PlayerUnavailabilityRepository unavailabilities, RotationPlanRepository plans,
                           ProfileCodes codes, ObjectMapper json, AuditService audit) {
        this.players = players;
        this.unavailabilities = unavailabilities;
        this.plans = plans;
        this.codes = codes;
        this.json = json;
        this.audit = audit;
    }

    public Format format(Game g) {
        ProfileCodes.MatchFormat f = codes.matchFormat(g.getTeam());
        return new Format(f.periods(), f.periodMinutes(), f.lineupSize(), f.periodLabel());
    }

    /** Effectif vu par le moteur : un joueur absent à la date du match est indisponible, avec son motif. */
    public List<Candidate> candidates(Game g) {
        Map<UUID, PlayerUnavailability> absent = new HashMap<>();
        for (PlayerUnavailability u : unavailabilities.findActiveForTeam(g.getTeam().getId(), g.getDate())) {
            absent.putIfAbsent(u.getPlayer().getId(), u);
        }
        List<Candidate> out = new ArrayList<>();
        for (Player p : players.findByTeamIdAndDeletedAtIsNullOrderByJerseyNumberAsc(g.getTeam().getId())) {
            Set<String> pos = new LinkedHashSet<>();
            String main = null;
            for (PlayerPosition pp : p.getPositions()) if (pp.isMain()) main = pp.getPositionCode();
            if (main != null) pos.add(main);
            for (PlayerPosition pp : p.getPositions()) pos.add(pp.getPositionCode());
            PlayerUnavailability u = absent.get(p.getId());
            boolean available = u == null && p.getStatus() != Player.Status.UNAVAILABLE;
            String reason = u != null ? REASONS.get(u.getReason()) : available ? null : "indisponible";
            out.add(new Candidate(p.getId(), label(p), pos, main, available, reason));
        }
        return out;
    }

    /** Effectif du match avec identité et disponibilité à la date du match. */
    public record RosterEntry(UUID id, String label, String firstName, String lastName, Integer jerseyNumber, boolean available, String unavailableReason) {}

    public List<RosterEntry> roster(Game g) {
        Map<UUID, Player> byId = new HashMap<>();
        players.findByTeamIdAndDeletedAtIsNullOrderByJerseyNumberAsc(g.getTeam().getId()).forEach(p -> byId.put(p.getId(), p));
        return candidates(g).stream().map(c -> {
            Player p = byId.get(c.id());
            return new RosterEntry(c.id(), c.label(), p.getFirstName(), p.getLastName(), p.getJerseyNumber(), c.available(), c.unavailableReason());
        }).toList();
    }

    static String label(Player p) {
        return (p.getJerseyNumber() == null ? "" : "#" + p.getJerseyNumber() + " ") + p.getLastName();
    }

    @Transactional(readOnly = true)
    public Loaded load(Game g) {
        Optional<RotationPlan> plan = plans.findById(g.getId());
        if (plan.isEmpty()) return new Loaded(Document.empty(), 0, false, null);
        Document d = json.readValue(plan.get().getData(), Document.class);
        return new Loaded(new Document(d.settings() == null ? Settings.empty() : d.settings().normalized(),
                d.planned() == null ? List.of() : d.planned(), d.actual() == null ? List.of() : d.actual()),
                plan.get().getVersion(), true, plan.get().getUpdatedAt());
    }

    @Transactional
    public void save(Game g, Document doc, Integer version, UUID userId) {
        Optional<RotationPlan> existing = plans.findById(g.getId());
        int current = existing.map(RotationPlan::getVersion).orElse(0);
        if (existing.isPresent() && (version == null || version != current)) {
            throw new ApiException(HttpStatus.CONFLICT, "STALE_VERSION", "Cette rotation a été modifiée entre-temps. Rechargez-la.");
        }
        RotationPlan p = existing.orElseGet(() -> new RotationPlan(g.getId()));
        p.store(json.writeValueAsString(doc), userId, Instant.now());
        plans.saveAndFlush(p);
        audit.record(userId, existing.isPresent() ? "ROTATION_UPDATED" : "ROTATION_CREATED", null, "game=" + g.getId());
    }

    // ------------------------------------------------------------------ Validation (§7.1 : règles côté serveur)

    private static ApiException invalid(String code, String message) {
        return new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, code, message);
    }

    public Settings checkSettings(Game g, Settings raw, Format f, List<Candidate> roster) {
        Settings st = (raw == null ? Settings.empty() : raw).normalized();
        Set<UUID> known = new HashSet<>();
        roster.forEach(c -> known.add(c.id()));
        Set<String> positions = codes.positions(g.getTeam()).keySet();
        int S = f.slots(), L = f.lineupSize();

        if (!st.starters().isEmpty()) {
            if (st.starters().size() != L || new HashSet<>(st.starters()).size() != L) {
                throw invalid("INVALID_STARTERS", "Le cinq de départ doit compter " + L + " joueurs différents.");
            }
            requireKnown(st.starters(), known);
        }
        for (Map.Entry<String, List<UUID>> e : st.benchByPosition().entrySet()) {
            if (!positions.contains(e.getKey())) throw invalid("INVALID_POSITION", "Poste inconnu du profil de sport : " + e.getKey());
            if (e.getValue() != null) {
                requireKnown(e.getValue(), known);
                if (e.getValue().size() > 15) throw invalid("INVALID_BENCH", "Trop de remplaçants pour un poste.");
            }
        }
        for (Map.Entry<UUID, Integer> e : st.targetMinutes().entrySet()) {
            requireKnown(List.of(e.getKey()), known);
            if (e.getValue() != null && (e.getValue() < 0 || e.getValue() > S)) {
                throw invalid("INVALID_TARGET", "Le temps de jeu souhaité doit être compris entre 0 et " + S + " minutes.");
            }
        }
        if (st.tolerance() < 0 || st.tolerance() > 10) throw invalid("INVALID_TOLERANCE", "La tolérance doit être comprise entre 0 et 10 minutes.");
        if (st.combinations().size() > 30) throw invalid("INVALID_COMBINATION", "30 combinaisons au plus.");
        for (Combination c : st.combinations()) {
            if (c == null || c.type() == null || c.players() == null || c.players().size() < 2 || new HashSet<>(c.players()).size() != c.players().size()) {
                throw invalid("INVALID_COMBINATION", "Une combinaison associe au moins deux joueurs différents.");
            }
            if (c.type() == RotationModel.CombinationType.TOGETHER && c.players().size() > L) {
                throw invalid("INVALID_COMBINATION", "Une combinaison « ensemble » compte au plus " + L + " joueurs.");
            }
            requireKnown(c.players(), known);
        }
        Set<String> seen = new HashSet<>();
        for (PositionRule r : st.positionRules()) {
            if (r == null || !positions.contains(r.position()) || r.min() < 1 || r.min() > L || !seen.add(r.position())) {
                throw invalid("INVALID_POSITION_RULE", "Règle de poste invalide : un poste du profil, une fois, entre 1 et " + L + " joueurs.");
            }
        }
        if (st.maxStint() != null && (st.maxStint() < 1 || st.maxStint() > S)) {
            throw invalid("INVALID_MAX_STINT", "Le temps de jeu consécutif maximal doit être compris entre 1 et " + S + " minutes.");
        }
        return st;
    }

    /** Cinq prévu (toutes les minutes) et effectif (minutes jouées) : structure, joueurs connus et disponibles (F-EFF-04). */
    public void checkLineups(List<List<UUID>> lineups, boolean allowGaps, Format f, List<Candidate> roster, String what) {
        if (lineups == null || lineups.isEmpty()) return;
        Map<UUID, Candidate> byId = new HashMap<>();
        roster.forEach(c -> byId.put(c.id(), c));
        if (lineups.size() != f.slots()) {
            throw invalid("INVALID_PLAN", "Le " + what + " doit couvrir les " + f.slots() + " minutes du match.");
        }
        for (int s = 0; s < lineups.size(); s++) {
            List<UUID> l = lineups.get(s);
            if (l == null) {
                if (allowGaps) continue;
                throw invalid("INVALID_PLAN", "Minute " + (s + 1) + " : le " + what + " est vide.");
            }
            if (l.size() != f.lineupSize() || new HashSet<>(l).size() != l.size()) {
                throw invalid("INVALID_PLAN", "Minute " + (s + 1) + " : le " + what + " doit compter " + f.lineupSize() + " joueurs différents.");
            }
            for (UUID id : l) {
                Candidate c = byId.get(id);
                if (c == null) throw invalid("UNKNOWN_PLAYER", "Joueur inconnu dans le " + what + ".");
                if (!c.available()) {
                    throw invalid("UNAVAILABLE_PLAYER", c.label() + " est indisponible (" + c.unavailableReason() + ") : retirez-le du " + what
                            + " (minute " + (s + 1) + ").");
                }
            }
        }
    }

    private static void requireKnown(List<UUID> ids, Set<UUID> known) {
        for (UUID id : ids) if (id == null || !known.contains(id)) throw invalid("UNKNOWN_PLAYER", "Joueur inconnu dans l'équipe.");
    }
}
