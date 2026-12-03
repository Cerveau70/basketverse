package com.basketverse.backend.player;

import com.basketverse.backend.common.ApiException;
import com.basketverse.backend.common.CurrentUser;
import com.basketverse.backend.team.Permission;
import com.basketverse.backend.team.TeamAccess;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

/** Lecture de l'effectif (F-EFF-01, phase 1) ; création et modification en phase 6a. */
@RestController
public class PlayerController {

    public record PositionView(String code, boolean main) {}

    public record PlayerView(UUID id, UUID teamId, String firstName, String lastName, Integer jerseyNumber,
                             Integer heightCm, Player.Hand dominantHand, Player.Status status, LocalDate joinedOn,
                             List<PositionView> positions, String strengths, String weaknesses) {}

    private final PlayerRepository players;
    private final TeamAccess access;

    public PlayerController(PlayerRepository players, TeamAccess access) {
        this.players = players;
        this.access = access;
    }

    /** Encadrement : tout l'effectif. Joueur : uniquement sa fiche (R-05). */
    @GetMapping("/api/v1/teams/{teamId}/players")
    @Transactional(readOnly = true)
    public List<PlayerView> roster(@PathVariable UUID teamId) {
        TeamAccess.Access a = access.require(CurrentUser.get(), teamId, Permission.TEAM_READ);
        return players.findByTeamIdAndDeletedAtIsNullOrderByJerseyNumberAsc(teamId).stream()
                .filter(p -> a.canReadPlayer(p.getId()))
                .map(PlayerController::view)
                .toList();
    }

    @GetMapping("/api/v1/players/{playerId}")
    @Transactional(readOnly = true)
    public PlayerView one(@PathVariable UUID playerId) {
        CurrentUser me = CurrentUser.get();
        Player p = players.findByIdAndDeletedAtIsNull(playerId).orElseThrow(() -> ApiException.notFound("PLAYER_NOT_FOUND"));
        TeamAccess.Access a = access.of(me, p.getTeam().getId());
        if (!a.canReadPlayer(p.getId())) access.denied(me, "player=" + playerId);
        return view(p);
    }

    static PlayerView view(Player p) {
        List<PositionView> positions = p.getPositions().stream()
                .sorted(Comparator.comparing(PlayerPosition::isMain).reversed().thenComparing(PlayerPosition::getPositionCode))
                .map(x -> new PositionView(x.getPositionCode(), x.isMain()))
                .toList();
        return new PlayerView(p.getId(), p.getTeam().getId(), p.getFirstName(), p.getLastName(), p.getJerseyNumber(),
                p.getHeightCm(), p.getDominantHand(), p.getStatus(), p.getJoinedOn(), positions, p.getStrengths(), p.getWeaknesses());
    }
}
