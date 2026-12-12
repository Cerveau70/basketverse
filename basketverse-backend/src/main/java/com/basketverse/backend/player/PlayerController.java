package com.basketverse.backend.player;

import com.basketverse.backend.common.ApiException;
import com.basketverse.backend.common.CurrentUser;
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
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Module Effectif (F-EFF-01 à F-EFF-04). Droits vérifiés ici, fiche par fiche (§10, R-05) :
 * lecture de l'effectif complet par l'encadrement, de sa seule fiche par un joueur ; modification par
 * ROSTER_WRITE (entraîneur principal) ; indisponibilités par UNAVAILABILITY_WRITE (et préparateur physique).
 */
@RestController
public class PlayerController {

    public record PositionView(String code, boolean main) {}

    public record UnavailabilityView(UUID id, PlayerUnavailability.Reason reason, String note, LocalDate startDate,
                                     LocalDate endDate, LocalDate expectedReturn, boolean active) {}

    /**
     * {@code status} est le statut effectif (UNAVAILABLE pendant une absence) ; {@code squadRole} le rôle saisi.
     * {@code versatile} : au moins deux postes (F-EFF-03).
     */
    public record PlayerView(UUID id, UUID teamId, String firstName, String lastName, Integer jerseyNumber,
                             Integer heightCm, Player.Hand dominantHand, Player.Status status, PlayerService.SquadRole squadRole,
                             LocalDate joinedOn, List<PositionView> positions, boolean versatile, String strengths, String weaknesses,
                             String objectives, boolean hasPhoto, UnavailabilityView currentUnavailability) {}

    public record HistoryView(UUID id, Instant occurredAt, String kind, String summary) {}

    public record PositionRequest(@NotBlank @Size(max = 40) String code, boolean main) {}

    public record PlayerRequest(
            @NotBlank @Size(max = 80) String firstName,
            @NotBlank @Size(max = 80) String lastName,
            @Min(0) @Max(99) Integer jerseyNumber,
            @Min(100) @Max(260) Integer heightCm,
            Player.Hand dominantHand,
            @NotNull PlayerService.SquadRole squadRole,
            LocalDate joinedOn,
            @NotEmpty @Size(max = 5) List<@Valid @NotNull PositionRequest> positions,
            @Size(max = 2000) String strengths,
            @Size(max = 2000) String weaknesses,
            @Size(max = 2000) String objectives) {

        PlayerService.PlayerInput toInput() {
            return new PlayerService.PlayerInput(firstName, lastName, jerseyNumber, heightCm, dominantHand, squadRole, joinedOn,
                    positions.stream().map(p -> new PlayerService.PositionInput(p.code(), p.main())).toList(),
                    strengths, weaknesses, objectives);
        }
    }

    public record UnavailabilityRequest(
            @NotNull PlayerUnavailability.Reason reason,
            @Size(max = 500) String note,
            @NotNull LocalDate startDate,
            LocalDate endDate,
            LocalDate expectedReturn) {

        PlayerService.UnavailabilityInput toInput() {
            return new PlayerService.UnavailabilityInput(reason, note, startDate, endDate, expectedReturn);
        }
    }

    private final PlayerRepository players;
    private final PlayerUnavailabilityRepository unavailabilities;
    private final TeamRepository teams;
    private final PlayerService service;
    private final TeamAccess access;

    public PlayerController(PlayerRepository players, PlayerUnavailabilityRepository unavailabilities, TeamRepository teams,
                            PlayerService service, TeamAccess access) {
        this.players = players;
        this.unavailabilities = unavailabilities;
        this.teams = teams;
        this.service = service;
        this.access = access;
    }

    // ------------------------------------------------------------------ Lecture

    /** Encadrement : tout l'effectif. Joueur : uniquement sa fiche (R-05). */
    @GetMapping("/api/v1/teams/{teamId}/players")
    @Transactional(readOnly = true)
    public List<PlayerView> roster(@PathVariable UUID teamId) {
        TeamAccess.Access a = access.require(CurrentUser.get(), teamId, Permission.TEAM_READ);
        Map<UUID, PlayerUnavailability> active = service.activeUnavailabilities(teamId);
        LocalDate day = service.today();
        return players.findByTeamIdAndDeletedAtIsNullOrderByJerseyNumberAsc(teamId).stream()
                .filter(p -> a.canReadPlayer(p.getId()))
                .map(p -> view(p, active.get(p.getId()), day))
                .toList();
    }

    @GetMapping("/api/v1/players/{playerId}")
    @Transactional(readOnly = true)
    public PlayerView one(@PathVariable UUID playerId) {
        Player p = readable(playerId);
        return view(p, service.activeUnavailability(p.getId()), service.today());
    }

    @GetMapping("/api/v1/players/{playerId}/history")
    @Transactional(readOnly = true)
    public List<HistoryView> history(@PathVariable UUID playerId) {
        Player p = readable(playerId);
        return service.history(p.getId()).stream().map(h -> new HistoryView(h.getId(), h.getOccurredAt(), h.getKind(), h.getSummary())).toList();
    }

    @GetMapping("/api/v1/players/{playerId}/unavailabilities")
    @Transactional(readOnly = true)
    public List<UnavailabilityView> unavailabilities(@PathVariable UUID playerId) {
        Player p = readable(playerId);
        LocalDate day = service.today();
        return unavailabilities.findByPlayerIdOrderByStartDateDesc(p.getId()).stream().map(u -> view(u, day)).toList();
    }

    @GetMapping("/api/v1/players/{playerId}/photo")
    @Transactional(readOnly = true)
    public ResponseEntity<byte[]> photo(@PathVariable UUID playerId) {
        Player p = readable(playerId);
        byte[] bytes = service.photo(p);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(p.getPhotoType()))
                .cacheControl(CacheControl.noCache().cachePrivate())
                .header("X-Content-Type-Options", "nosniff")
                .body(bytes);
    }

    // ------------------------------------------------------------------ Écriture (ROSTER_WRITE)

    @PostMapping("/api/v1/teams/{teamId}/players")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public PlayerView create(@PathVariable UUID teamId, @Valid @RequestBody PlayerRequest body) {
        CurrentUser me = CurrentUser.get();
        access.require(me, teamId, Permission.ROSTER_WRITE);
        Team team = teams.findById(teamId).filter(t -> !t.isDeleted()).orElseThrow(() -> ApiException.notFound("TEAM_NOT_FOUND"));
        Player p = service.create(team, body.toInput(), me.id());
        return view(p, null, service.today());
    }

    @PutMapping("/api/v1/players/{playerId}")
    @Transactional
    public PlayerView update(@PathVariable UUID playerId, @Valid @RequestBody PlayerRequest body) {
        CurrentUser me = CurrentUser.get();
        Player p = writable(playerId, Permission.ROSTER_WRITE);
        service.update(p, body.toInput(), me.id());
        return view(p, service.activeUnavailability(p.getId()), service.today());
    }

    @DeleteMapping("/api/v1/players/{playerId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void delete(@PathVariable UUID playerId) {
        CurrentUser me = CurrentUser.get();
        service.delete(writable(playerId, Permission.ROSTER_WRITE), me.id());
    }

    /** Photo : corps brut de l'image (JPEG, PNG ou WebP, 2 Mo au plus), type vérifié par signature. */
    @PutMapping(path = "/api/v1/players/{playerId}/photo", consumes = {MediaType.IMAGE_JPEG_VALUE, MediaType.IMAGE_PNG_VALUE, "image/webp"})
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void putPhoto(@PathVariable UUID playerId, @RequestBody byte[] image) {
        CurrentUser me = CurrentUser.get();
        service.setPhoto(writable(playerId, Permission.ROSTER_WRITE), image, me.id());
    }

    @DeleteMapping("/api/v1/players/{playerId}/photo")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void deletePhoto(@PathVariable UUID playerId) {
        CurrentUser me = CurrentUser.get();
        service.removePhoto(writable(playerId, Permission.ROSTER_WRITE), me.id());
    }

    // ------------------------------------------------------------------ Indisponibilités (UNAVAILABILITY_WRITE)

    @PostMapping("/api/v1/players/{playerId}/unavailabilities")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public UnavailabilityView addUnavailability(@PathVariable UUID playerId, @Valid @RequestBody UnavailabilityRequest body) {
        CurrentUser me = CurrentUser.get();
        Player p = writable(playerId, Permission.UNAVAILABILITY_WRITE);
        return view(service.addUnavailability(p, body.toInput(), me.id()), service.today());
    }

    @PutMapping("/api/v1/unavailabilities/{id}")
    @Transactional
    public UnavailabilityView updateUnavailability(@PathVariable UUID id, @Valid @RequestBody UnavailabilityRequest body) {
        CurrentUser me = CurrentUser.get();
        PlayerUnavailability u = unavailability(id);
        return view(service.updateUnavailability(u, body.toInput(), me.id()), service.today());
    }

    @DeleteMapping("/api/v1/unavailabilities/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void deleteUnavailability(@PathVariable UUID id) {
        CurrentUser me = CurrentUser.get();
        service.deleteUnavailability(unavailability(id), me.id());
    }

    // ------------------------------------------------------------------ Contrôles d'accès

    private Player readable(UUID playerId) {
        CurrentUser me = CurrentUser.get();
        Player p = players.findByIdAndDeletedAtIsNull(playerId).orElseThrow(() -> ApiException.notFound("PLAYER_NOT_FOUND"));
        TeamAccess.Access a = access.of(me, p.getTeam().getId());
        if (!a.canReadPlayer(p.getId())) access.denied(me, "player=" + playerId);
        return p;
    }

    private Player writable(UUID playerId, Permission permission) {
        CurrentUser me = CurrentUser.get();
        Player p = players.findByIdAndDeletedAtIsNull(playerId).orElseThrow(() -> ApiException.notFound("PLAYER_NOT_FOUND"));
        access.require(me, p.getTeam().getId(), permission);
        return p;
    }

    private PlayerUnavailability unavailability(UUID id) {
        PlayerUnavailability u = unavailabilities.findById(id)
                .filter(x -> !x.getPlayer().isDeleted())
                .orElseThrow(() -> ApiException.notFound("UNAVAILABILITY_NOT_FOUND"));
        access.require(CurrentUser.get(), u.getPlayer().getTeam().getId(), Permission.UNAVAILABILITY_WRITE);
        return u;
    }

    // ------------------------------------------------------------------ Vues

    public static PlayerView view(Player p, PlayerUnavailability active, LocalDate day) {
        List<PositionView> positions = p.getPositions().stream()
                .sorted(Comparator.comparing(PlayerPosition::isMain).reversed().thenComparing(PlayerPosition::getPositionCode))
                .map(x -> new PositionView(x.getPositionCode(), x.isMain()))
                .toList();
        return new PlayerView(p.getId(), p.getTeam().getId(), p.getFirstName(), p.getLastName(), p.getJerseyNumber(),
                p.getHeightCm(), p.getDominantHand(), PlayerService.effectiveStatus(p, active != null), PlayerService.squadRole(p),
                p.getJoinedOn(), positions, positions.size() >= 2, p.getStrengths(), p.getWeaknesses(), p.getObjectives(),
                p.getPhotoPath() != null, active == null ? null : view(active, day));
    }

    /** Vue simplifiée pour les appels qui n'ont pas l'indisponibilité en main. */
    public static PlayerView view(Player p) {
        return view(p, null, LocalDate.now());
    }

    static UnavailabilityView view(PlayerUnavailability u, LocalDate day) {
        return new UnavailabilityView(u.getId(), u.getReason(), u.getNote(), u.getStartDate(), u.getEndDate(), u.getExpectedReturn(),
                u.isActiveOn(day));
    }
}
