package com.basketverse.backend.player;

import com.basketverse.backend.common.ApiException;
import com.basketverse.backend.storage.FileStorage;
import com.basketverse.backend.team.MembershipRepository;
import com.basketverse.backend.team.Team;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Règles du module Effectif (F-EFF-01 à F-EFF-04), uniquement côté serveur (§7.1) :
 * postes conformes au profil de sport, un seul poste principal, numéro unique dans l'équipe,
 * statut effectif déduit des indisponibilités, historique de la fiche.
 */
@Service
public class PlayerService {

    /** Rôle dans l'effectif, saisi par l'encadrement. */
    public enum SquadRole { STARTER, SUBSTITUTE }

    public record PositionInput(String code, boolean main) {}

    public record PlayerInput(String firstName, String lastName, Integer jerseyNumber, Integer heightCm, Player.Hand dominantHand,
                              SquadRole squadRole, LocalDate joinedOn, List<PositionInput> positions,
                              String strengths, String weaknesses, String objectives) {}

    public record UnavailabilityInput(PlayerUnavailability.Reason reason, String note, LocalDate startDate,
                                      LocalDate endDate, LocalDate expectedReturn) {}

    private final PlayerRepository players;
    private final PlayerUnavailabilityRepository unavailabilities;
    private final PlayerHistoryRepository history;
    private final MembershipRepository memberships;
    private final FileStorage storage;
    private final ObjectMapper json;
    private final Clock clock;

    public PlayerService(PlayerRepository players, PlayerUnavailabilityRepository unavailabilities, PlayerHistoryRepository history,
                         MembershipRepository memberships, FileStorage storage, ObjectMapper json) {
        this.players = players;
        this.unavailabilities = unavailabilities;
        this.history = history;
        this.memberships = memberships;
        this.storage = storage;
        this.json = json;
        this.clock = Clock.systemDefaultZone();
    }

    public LocalDate today() {
        return LocalDate.now(clock);
    }

    // ------------------------------------------------------------------ Statut effectif

    /** Statut affiché : indisponible si une absence est en cours (ou fiche de phase 1 marquée indisponible). */
    public static Player.Status effectiveStatus(Player p, boolean activeUnavailability) {
        if (activeUnavailability || p.getStatus() == Player.Status.UNAVAILABLE) return Player.Status.UNAVAILABLE;
        return p.getStatus();
    }

    public static SquadRole squadRole(Player p) {
        return p.getStatus() == Player.Status.STARTER ? SquadRole.STARTER : SquadRole.SUBSTITUTE;
    }

    /** Indisponibilité en cours par joueur, pour toute l'équipe (une requête). */
    @Transactional(readOnly = true)
    public Map<UUID, PlayerUnavailability> activeUnavailabilities(UUID teamId) {
        return unavailabilities.findActiveForTeam(teamId, today()).stream()
                .collect(Collectors.toMap(u -> u.getPlayer().getId(), Function.identity(), (a, b) -> a));
    }

    @Transactional(readOnly = true)
    public PlayerUnavailability activeUnavailability(UUID playerId) {
        LocalDate day = today();
        return unavailabilities.findByPlayerIdOrderByStartDateDesc(playerId).stream()
                .filter(u -> u.isActiveOn(day)).findFirst().orElse(null);
    }

    // ------------------------------------------------------------------ Fiche joueur

    @Transactional
    public Player create(Team team, PlayerInput in, UUID userId) {
        Set<PlayerPosition> positions = checkedPositions(team, in.positions());
        checkJersey(team.getId(), in.jerseyNumber(), null);
        Player p = new Player(team, in.firstName().trim(), in.lastName().trim(), in.jerseyNumber(), in.heightCm(),
                in.dominantHand(), toStatus(in.squadRole()), in.joinedOn());
        p.update(in.firstName().trim(), in.lastName().trim(), in.jerseyNumber(), in.heightCm(), in.dominantHand(),
                toStatus(in.squadRole()), in.joinedOn(), blank(in.strengths()), blank(in.weaknesses()), blank(in.objectives()));
        p.replacePositions(positions);
        players.save(p);
        record(p.getId(), userId, "CREATED", "Fiche créée : " + p.getFirstName() + " " + p.getLastName()
                + (p.getJerseyNumber() == null ? "" : ", n° " + p.getJerseyNumber()));
        return p;
    }

    @Transactional
    public Player update(Player p, PlayerInput in, UUID userId) {
        Set<PlayerPosition> positions = checkedPositions(p.getTeam(), in.positions());
        checkJersey(p.getTeam().getId(), in.jerseyNumber(), p.getId());
        List<String> changes = new ArrayList<>();
        String name = in.firstName().trim() + " " + in.lastName().trim();
        if (!name.equals(p.getFirstName() + " " + p.getLastName())) changes.add("nom : " + name);
        if (!Objects.equals(in.jerseyNumber(), p.getJerseyNumber())) changes.add("numéro : " + label(p.getJerseyNumber()) + " → " + label(in.jerseyNumber()));
        if (in.squadRole() != squadRole(p) || p.getStatus() == Player.Status.UNAVAILABLE) {
            changes.add("rôle : " + roleLabel(squadRole(p)) + " → " + roleLabel(in.squadRole()));
        }
        if (!positionsText(positions).equals(positionsText(p.getPositions()))) {
            changes.add("postes : " + positionsText(p.getPositions()) + " → " + positionsText(positions));
        }
        if (!Objects.equals(in.heightCm(), p.getHeightCm())) changes.add("taille : " + label(in.heightCm()) + " cm");
        if (in.dominantHand() != p.getDominantHand()) changes.add("main dominante modifiée");
        if (!Objects.equals(blank(in.objectives()), p.getObjectives())) changes.add("objectifs mis à jour");
        if (!Objects.equals(blank(in.strengths()), p.getStrengths()) || !Objects.equals(blank(in.weaknesses()), p.getWeaknesses())) {
            changes.add("points forts / faibles mis à jour");
        }
        p.update(in.firstName().trim(), in.lastName().trim(), in.jerseyNumber(), in.heightCm(), in.dominantHand(),
                toStatus(in.squadRole()), in.joinedOn(), blank(in.strengths()), blank(in.weaknesses()), blank(in.objectives()));
        p.replacePositions(positions);
        if (!changes.isEmpty()) record(p.getId(), userId, "UPDATED", capitalize(String.join(" ; ", changes)));
        return p;
    }

    @Transactional
    public void delete(Player p, UUID userId) {
        // Un compte joueur relié à la fiche doit d'abord être détaché (§4) : pas de connexion orpheline.
        if (memberships.existsByPlayerId(p.getId())) {
            throw new ApiException(HttpStatus.CONFLICT, "PLAYER_HAS_ACCOUNT", "Ce joueur a un compte relié à sa fiche");
        }
        p.delete();
        record(p.getId(), userId, "DELETED", "Fiche supprimée");
    }

    @Transactional
    public void setPhoto(Player p, byte[] data, UUID userId) {
        FileStorage.StoredImage img = storage.saveImage("photos", data);
        String old = p.getPhotoPath();
        p.setPhoto(img.path(), img.contentType());
        storage.delete(old);
        record(p.getId(), userId, "PHOTO", old == null ? "Photo ajoutée" : "Photo remplacée");
    }

    @Transactional
    public void removePhoto(Player p, UUID userId) {
        if (p.getPhotoPath() == null) return;
        storage.delete(p.getPhotoPath());
        p.setPhoto(null, null);
        record(p.getId(), userId, "PHOTO", "Photo retirée");
    }

    public byte[] photo(Player p) {
        if (p.getPhotoPath() == null) throw ApiException.notFound("PHOTO_NOT_FOUND");
        return storage.read(p.getPhotoPath());
    }

    // ------------------------------------------------------------------ Indisponibilités

    @Transactional
    public PlayerUnavailability addUnavailability(Player p, UnavailabilityInput in, UUID userId) {
        checkDates(in);
        PlayerUnavailability u = unavailabilities.save(new PlayerUnavailability(p, in.reason(), blank(in.note()), in.startDate(),
                in.endDate(), in.expectedReturn()));
        record(p.getId(), userId, "UNAVAILABILITY", "Indisponibilité ajoutée : " + reasonLabel(in.reason()) + " à partir du " + fr(in.startDate())
                + (in.expectedReturn() == null ? "" : ", retour prévu le " + fr(in.expectedReturn())));
        return u;
    }

    @Transactional
    public PlayerUnavailability updateUnavailability(PlayerUnavailability u, UnavailabilityInput in, UUID userId) {
        checkDates(in);
        u.update(in.reason(), blank(in.note()), in.startDate(), in.endDate(), in.expectedReturn());
        record(u.getPlayer().getId(), userId, "UNAVAILABILITY", "Indisponibilité modifiée : " + reasonLabel(in.reason())
                + (in.endDate() == null ? ", en cours" : ", jusqu'au " + fr(in.endDate())));
        return u;
    }

    @Transactional
    public void deleteUnavailability(PlayerUnavailability u, UUID userId) {
        unavailabilities.delete(u);
        record(u.getPlayer().getId(), userId, "UNAVAILABILITY", "Indisponibilité supprimée (" + reasonLabel(u.getReason()) + ")");
    }

    // ------------------------------------------------------------------ Règles

    /** Codes de poste du profil de sport de l'équipe. */
    Set<String> positionCodes(Team team) {
        JsonNode profile = json.readTree(team.getSportProfile().getConfig());
        Set<String> codes = new LinkedHashSet<>();
        for (JsonNode pos : profile.path("positions")) codes.add(pos.path("code").asText());
        return codes;
    }

    private Set<PlayerPosition> checkedPositions(Team team, List<PositionInput> in) {
        Set<String> allowed = positionCodes(team);
        Set<String> seen = new HashSet<>();
        long mains = 0;
        Set<PlayerPosition> out = new LinkedHashSet<>();
        for (PositionInput pi : in) {
            if (!allowed.contains(pi.code())) {
                throw new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "INVALID_POSITIONS", "Poste inconnu pour ce sport : " + pi.code());
            }
            if (!seen.add(pi.code())) {
                throw new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "INVALID_POSITIONS", "Poste en double : " + pi.code());
            }
            if (pi.main()) mains++;
            out.add(new PlayerPosition(pi.code(), pi.main()));
        }
        if (mains != 1) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "INVALID_POSITIONS", "Un et un seul poste principal est attendu");
        }
        return out;
    }

    private void checkJersey(UUID teamId, Integer number, UUID self) {
        if (number == null) return;
        boolean taken = players.findByTeamIdAndDeletedAtIsNullOrderByJerseyNumberAsc(teamId).stream()
                .anyMatch(o -> number.equals(o.getJerseyNumber()) && !o.getId().equals(self));
        if (taken) throw new ApiException(HttpStatus.CONFLICT, "JERSEY_TAKEN", "Le numéro " + number + " est déjà attribué");
    }

    private static void checkDates(UnavailabilityInput in) {
        if (in.endDate() != null && in.endDate().isBefore(in.startDate())) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "INVALID_DATES", "La fin précède le début");
        }
        if (in.expectedReturn() != null && in.expectedReturn().isBefore(in.startDate())) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "INVALID_DATES", "Le retour prévu précède le début");
        }
    }

    @Transactional(readOnly = true)
    public List<PlayerHistory> history(UUID playerId) {
        return history.findTop100ByPlayerIdOrderByOccurredAtDesc(playerId);
    }

    public void recordHistory(UUID playerId, UUID userId, String kind, String summary) {
        record(playerId, userId, kind, summary);
    }

    private void record(UUID playerId, UUID userId, String kind, String summary) {
        history.save(new PlayerHistory(playerId, userId, kind, summary));
    }

    private static Player.Status toStatus(SquadRole r) {
        return r == SquadRole.STARTER ? Player.Status.STARTER : Player.Status.SUBSTITUTE;
    }

    private static String positionsText(Set<PlayerPosition> ps) {
        return ps.stream().sorted(Comparator.comparing(PlayerPosition::isMain).reversed().thenComparing(PlayerPosition::getPositionCode))
                .map(x -> x.getPositionCode().toUpperCase() + (x.isMain() ? "" : " (secondaire)"))
                .collect(Collectors.joining(", "));
    }

    private static String blank(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    private static String label(Integer n) {
        return n == null ? "aucun" : n.toString();
    }

    private static String roleLabel(SquadRole r) {
        return r == SquadRole.STARTER ? "titulaire" : "remplaçant";
    }

    static String reasonLabel(PlayerUnavailability.Reason r) {
        return switch (r) {
            case INJURY -> "blessure";
            case ILLNESS -> "maladie";
            case SUSPENSION -> "suspension";
            case PERSONAL -> "raison personnelle";
            case SELECTION -> "sélection";
            case OTHER -> "autre motif";
        };
    }

    private static final java.time.format.DateTimeFormatter FR_DATE =
            java.time.format.DateTimeFormatter.ofPattern("d MMMM yyyy", java.util.Locale.FRENCH);

    /** Date lisible dans l'historique (« 15 janvier 2027 »). */
    static String fr(LocalDate d) {
        return d.format(FR_DATE);
    }

    private static String capitalize(String s) {
        return s.isEmpty() ? s : Character.toUpperCase(s.charAt(0)) + s.substring(1);
    }
}
