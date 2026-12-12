package com.basketverse.backend.rotation;

import com.basketverse.backend.common.CurrentUser;
import com.basketverse.backend.game.Game;
import com.basketverse.backend.game.GameController;
import com.basketverse.backend.game.GameRepository;
import com.basketverse.backend.common.ApiException;
import com.basketverse.backend.player.Player;
import com.basketverse.backend.player.PlayerRepository;
import com.basketverse.backend.rotation.RotationAnalysis.Analysis;
import com.basketverse.backend.rotation.RotationModel.Candidate;
import com.basketverse.backend.rotation.RotationModel.Format;
import com.basketverse.backend.rotation.RotationModel.Issue;
import com.basketverse.backend.rotation.RotationModel.Settings;
import com.basketverse.backend.sport.ProfileCodes;
import com.basketverse.backend.team.Permission;
import com.basketverse.backend.team.TeamAccess;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Rotations d'un match (F-ROT-01 à 05). Lecture : encadrement (ROSTER_READ) ; écriture et proposition : ROTATIONS_WRITE.
 * Le moteur de proposition et toutes les analyses tournent côté serveur.
 */
@RestController
public class RotationController {

    public record FormatView(int periods, int periodMinutes, String periodLabel, int lineupSize, int slots) {}

    public record PositionView(String code, String label) {}

    public record PlayerView(UUID id, String firstName, String lastName, Integer jerseyNumber, String label, List<String> positions,
                             String mainPosition, boolean available, String unavailableReason) {}

    public record RotationView(UUID gameId, GameController.GameView game, FormatView format, List<PositionView> positions,
                               List<PlayerView> players, Settings settings, List<List<UUID>> planned, List<List<UUID>> actual,
                               Analysis analysis, int version, boolean saved, Instant updatedAt, boolean canEdit) {}

    public record RotationRequest(Settings settings, List<List<UUID>> planned, List<List<UUID>> actual, Integer version) {}

    public record ProposalRequest(Settings settings) {}

    public record ProposalView(List<List<UUID>> planned, List<Issue> conflicts, Map<UUID, Integer> targets, Analysis analysis) {}

    private final GameRepository games;
    private final PlayerRepository players;
    private final RotationService service;
    private final ProfileCodes codes;
    private final TeamAccess access;

    public RotationController(GameRepository games, PlayerRepository players, RotationService service, ProfileCodes codes, TeamAccess access) {
        this.games = games;
        this.players = players;
        this.service = service;
        this.codes = codes;
        this.access = access;
    }

    @GetMapping("/api/v1/games/{gameId}/rotation")
    @Transactional(readOnly = true)
    public RotationView get(@PathVariable UUID gameId) {
        Game g = game(gameId);
        TeamAccess.Access a = access.require(CurrentUser.get(), g.getTeam().getId(), Permission.ROSTER_READ);
        return view(g, service.load(g), a.allows(Permission.ROTATIONS_WRITE));
    }

    @PutMapping("/api/v1/games/{gameId}/rotation")
    @Transactional
    public RotationView save(@PathVariable UUID gameId, @RequestBody RotationRequest body) {
        CurrentUser me = CurrentUser.get();
        Game g = game(gameId);
        access.require(me, g.getTeam().getId(), Permission.ROTATIONS_WRITE);
        Format f = service.format(g);
        List<Candidate> roster = service.candidates(g);
        Settings st = service.checkSettings(g, body.settings(), f, roster);
        service.checkLineups(body.planned(), false, f, roster, "cinq prévu");
        service.checkLineups(body.actual(), true, f, roster, "cinq effectif");
        RotationService.Document doc = new RotationService.Document(st,
                body.planned() == null ? List.of() : body.planned(), body.actual() == null ? List.of() : body.actual());
        service.save(g, doc, body.version(), me.id());
        return view(g, service.load(g), true);
    }

    /** Proposition du moteur (F-ROT-04), non enregistrée : le coach la relit, la modifie puis l'enregistre (R-04). */
    @PostMapping("/api/v1/games/{gameId}/rotation/proposal")
    @Transactional(readOnly = true)
    public ProposalView propose(@PathVariable UUID gameId, @RequestBody ProposalRequest body) {
        Game g = game(gameId);
        access.require(CurrentUser.get(), g.getTeam().getId(), Permission.ROTATIONS_WRITE);
        Format f = service.format(g);
        List<Candidate> roster = service.candidates(g);
        Settings st = service.checkSettings(g, body.settings(), f, roster);
        RotationEngine.Proposal p = RotationEngine.propose(f, roster, st);
        Analysis analysis = p.blocked() ? null : RotationAnalysis.analyze(f, roster, st, p.planned(), List.of());
        return new ProposalView(p.planned(), p.conflicts(), p.targets(), analysis);
    }

    /** Analyse d'un brouillon (modification manuelle non enregistrée) : mêmes calculs que pour un plan enregistré. */
    @PostMapping("/api/v1/games/{gameId}/rotation/analysis")
    @Transactional(readOnly = true)
    public Analysis analyze(@PathVariable UUID gameId, @RequestBody RotationRequest body) {
        Game g = game(gameId);
        access.require(CurrentUser.get(), g.getTeam().getId(), Permission.ROSTER_READ);
        Format f = service.format(g);
        List<Candidate> roster = service.candidates(g);
        Settings st = service.checkSettings(g, body.settings(), f, roster);
        service.checkLineups(body.planned(), false, f, roster, "cinq prévu");
        service.checkLineups(body.actual(), true, f, roster, "cinq effectif");
        return RotationAnalysis.analyze(f, roster, st, body.planned(), body.actual());
    }

    private Game game(UUID id) {
        return games.findByIdAndDeletedAtIsNull(id).orElseThrow(() -> ApiException.notFound("GAME_NOT_FOUND"));
    }

    private RotationView view(Game g, RotationService.Loaded loaded, boolean canEdit) {
        Format f = service.format(g);
        List<Candidate> roster = service.candidates(g);
        Map<UUID, Player> byId = new HashMap<>();
        players.findByTeamIdAndDeletedAtIsNullOrderByJerseyNumberAsc(g.getTeam().getId()).forEach(p -> byId.put(p.getId(), p));
        List<PlayerView> pv = new ArrayList<>();
        for (Candidate c : roster) {
            Player p = byId.get(c.id());
            pv.add(new PlayerView(c.id(), p.getFirstName(), p.getLastName(), p.getJerseyNumber(), c.label(), List.copyOf(c.positions()),
                    c.mainPosition(), c.available(), c.unavailableReason()));
        }
        List<PositionView> positions = codes.positions(g.getTeam()).entrySet().stream().map(e -> new PositionView(e.getKey(), e.getValue())).toList();
        RotationService.Document d = loaded.doc();
        Analysis analysis = RotationAnalysis.analyze(f, roster, d.settings(), d.planned(), d.actual());
        return new RotationView(g.getId(), GameController.view(g, loaded.saved(), canEdit),
                new FormatView(f.periods(), f.periodMinutes(), f.periodLabel(), f.lineupSize(), f.slots()), positions, pv,
                d.settings(), d.planned(), d.actual(), analysis, loaded.version(), loaded.saved(), loaded.updatedAt(), canEdit);
    }
}
