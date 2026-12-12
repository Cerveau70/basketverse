package com.basketverse.backend.game;

import com.basketverse.backend.audit.AuditService;
import com.basketverse.backend.common.ApiException;
import com.basketverse.backend.common.CurrentUser;
import com.basketverse.backend.rotation.RotationPlanRepository;
import com.basketverse.backend.team.Permission;
import com.basketverse.backend.team.Team;
import com.basketverse.backend.team.TeamAccess;
import com.basketverse.backend.team.TeamRepository;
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
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/** Matchs et adversaires (base de F-MAT-01). Lecture : membres de l'équipe ; écriture : MATCHES_WRITE. */
@RestController
public class GameController {

    public record GameRequest(@NotBlank @Size(max = 120) String opponentName, @NotNull LocalDate date, LocalTime startTime,
                              @Size(max = 120) String place, boolean home, @Size(max = 120) String competition,
                              @Size(max = 2000) String notes, Integer version) {}

    public record OpponentView(UUID id, String name) {}

    public record GameView(UUID id, OpponentView opponent, LocalDate date, LocalTime startTime, String place, boolean home,
                           String competition, String notes, int version, boolean past, boolean hasRotation, boolean editable) {}

    private final GameRepository games;
    private final OpponentRepository opponents;
    private final TeamRepository teams;
    private final RotationPlanRepository rotations;
    private final TeamAccess access;
    private final AuditService audit;

    public GameController(GameRepository games, OpponentRepository opponents, TeamRepository teams, RotationPlanRepository rotations,
                          TeamAccess access, AuditService audit) {
        this.games = games;
        this.opponents = opponents;
        this.teams = teams;
        this.rotations = rotations;
        this.access = access;
        this.audit = audit;
    }

    @GetMapping("/api/v1/teams/{teamId}/games")
    @Transactional(readOnly = true)
    public List<GameView> list(@PathVariable UUID teamId, @RequestParam(defaultValue = "all") String scope) {
        TeamAccess.Access a = access.require(CurrentUser.get(), teamId, Permission.TEAM_READ);
        LocalDate today = LocalDate.now();
        List<Game> list = switch (scope) {
            case "upcoming" -> games.findUpcoming(teamId, today);
            case "past" -> games.findForTeam(teamId).stream().filter(g -> g.getDate().isBefore(today)).toList().reversed();
            default -> games.findForTeam(teamId);
        };
        Set<UUID> planned = rotations.findAllById(list.stream().map(Game::getId).toList()).stream()
                .map(r -> r.getGameId()).collect(Collectors.toSet());
        return list.stream().map(g -> view(g, planned.contains(g.getId()), a.allows(Permission.MATCHES_WRITE))).toList();
    }

    @GetMapping("/api/v1/teams/{teamId}/opponents")
    @Transactional(readOnly = true)
    public List<OpponentView> opponents(@PathVariable UUID teamId) {
        access.require(CurrentUser.get(), teamId, Permission.TEAM_READ);
        return opponents.findByTeamIdAndDeletedAtIsNullOrderByNameAsc(teamId).stream().map(o -> new OpponentView(o.getId(), o.getName())).toList();
    }

    @PostMapping("/api/v1/teams/{teamId}/games")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public GameView create(@PathVariable UUID teamId, @Valid @RequestBody GameRequest body) {
        CurrentUser me = CurrentUser.get();
        access.require(me, teamId, Permission.MATCHES_WRITE);
        Team team = teams.findById(teamId).orElseThrow(() -> ApiException.notFound("TEAM_NOT_FOUND"));
        Instant now = Instant.now();
        Game g = new Game(team, me.id(), now);
        g.apply(header(team, body), now);
        g = games.save(g);
        audit.record(me.id(), "GAME_CREATED", null, "game=" + g.getId());
        return view(g, false, true);
    }

    @GetMapping("/api/v1/games/{id}")
    @Transactional(readOnly = true)
    public GameView get(@PathVariable UUID id) {
        Game g = existing(id);
        TeamAccess.Access a = access.require(CurrentUser.get(), g.getTeam().getId(), Permission.TEAM_READ);
        return view(g, rotations.existsById(id), a.allows(Permission.MATCHES_WRITE));
    }

    @PutMapping("/api/v1/games/{id}")
    @Transactional
    public GameView update(@PathVariable UUID id, @Valid @RequestBody GameRequest body) {
        CurrentUser me = CurrentUser.get();
        Game g = existing(id);
        access.require(me, g.getTeam().getId(), Permission.MATCHES_WRITE);
        if (body.version() != null && body.version() != g.getVersion()) {
            throw new ApiException(HttpStatus.CONFLICT, "STALE_VERSION", "Ce match a été modifié entre-temps. Rechargez-le.");
        }
        g.apply(header(g.getTeam(), body), Instant.now());
        games.flush();
        audit.record(me.id(), "GAME_UPDATED", null, "game=" + id);
        return view(g, rotations.existsById(id), true);
    }

    @DeleteMapping("/api/v1/games/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void delete(@PathVariable UUID id) {
        CurrentUser me = CurrentUser.get();
        Game g = existing(id);
        access.require(me, g.getTeam().getId(), Permission.MATCHES_WRITE);
        g.delete(Instant.now());
        audit.record(me.id(), "GAME_DELETED", null, "game=" + id);
    }

    public Game existing(UUID id) {
        return games.findByIdAndDeletedAtIsNull(id).orElseThrow(() -> ApiException.notFound("GAME_NOT_FOUND"));
    }

    /** Adversaire retrouvé par son nom (sans tenir compte de la casse), créé s'il est nouveau. */
    private Game.Header header(Team team, GameRequest body) {
        String name = body.opponentName().trim();
        Opponent o = opponents.findByName(team.getId(), name).orElseGet(() -> opponents.save(new Opponent(team, name, Instant.now())));
        return new Game.Header(o, body.date(), body.startTime(), blank(body.place()), body.home(), blank(body.competition()), blank(body.notes()));
    }

    private static String blank(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    public static GameView view(Game g, boolean hasRotation, boolean editable) {
        return new GameView(g.getId(), new OpponentView(g.getOpponent().getId(), g.getOpponent().getName()), g.getDate(), g.getStartTime(),
                g.getPlace(), g.isHome(), g.getCompetition(), g.getNotes(), g.getVersion(), g.getDate().isBefore(LocalDate.now()), hasRotation, editable);
    }
}
