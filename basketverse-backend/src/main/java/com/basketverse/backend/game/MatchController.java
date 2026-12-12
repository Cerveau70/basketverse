package com.basketverse.backend.game;

import com.basketverse.backend.common.ApiException;
import com.basketverse.backend.common.CurrentUser;
import com.basketverse.backend.rotation.RotationService;
import com.basketverse.backend.stats.StatsCatalog;
import com.basketverse.backend.stats.StatsEngine;
import com.basketverse.backend.tactic.TacticSystemRepository;
import com.basketverse.backend.team.Permission;
import com.basketverse.backend.team.TeamAccess;
import com.basketverse.backend.video.MediaRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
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

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * Matchs — saisie et statistiques (F-MAT-01 à 05, recette R-06). Lecture : membres de l'équipe, un joueur ne voyant
 * que ses propres lignes et événements ; écriture : MATCHES_WRITE. Tous les chiffres sont calculés par le serveur.
 */
@RestController
public class MatchController {

    public record PlayerRef(UUID id, String label, String firstName, String lastName, Integer jerseyNumber, boolean available, String unavailableReason) {}
    public record PlayerLine(PlayerRef player, StatsEngine.Line line) {}
    public record EventView(UUID id, UUID playerId, String type, Boolean made, Integer period, Double videoT, Double x, Double y) {}
    public record SystemRef(UUID id, String name) {}
    public record PlanView(List<SystemRef> offense, List<SystemRef> defense, List<StatsEngine.ObjectiveResult> objectives, String notes) {}
    public record VideoRef(UUID mediaId, String title, Long durationMs) {}
    public record Result(Integer ourScore, Integer theirScore, String outcome) {}

    public record MatchStatsView(UUID gameId, GameController.GameView game, boolean played, Result result, int computedPoints, String scoreCheck,
                                 String minutesSource, StatsCatalog catalog, List<PlayerRef> roster, List<PlayerLine> players, StatsEngine.Line team,
                                 List<EventView> events, PlanView plan, VideoRef video, boolean canEdit, boolean ownOnly) {}

    public record ResultRequest(Integer ourScore, Integer theirScore) {}
    public record MinutesRequest(Map<UUID, Integer> minutes) {}
    public record VideoRequest(UUID mediaId) {}
    public record EventRequest(UUID playerId, @NotBlank String type, Boolean made, Integer period, Double videoT, Double x, Double y) {}

    public record GameSummary(UUID gameId, LocalDate date, String opponent, boolean home, Integer ourScore, Integer theirScore, String outcome,
                              Integer computedPoints, Double fgPct, int events) {}
    public record Record(int wins, int losses, int draws) {}
    public record SeasonPlayer(PlayerRef player, int games, StatsEngine.Line totals, Map<String, Double> averages) {}
    public record Shot(UUID gameId, UUID playerId, String type, boolean made, double x, double y) {}
    public record SeasonView(StatsCatalog catalog, List<GameSummary> games, Record record, int gamesWithStats, StatsEngine.Line team,
                             Map<String, Double> averages, List<StatsEngine.Assessment> assessment, List<SeasonPlayer> players, List<Shot> shots,
                             Double pointsFor, Double pointsAgainst, boolean ownOnly) {}

    private final GameRepository games;
    private final GameEventRepository events;
    private final MatchService service;
    private final RotationService rotations;
    private final TacticSystemRepository tactics;
    private final MediaRepository media;
    private final TeamAccess access;

    public MatchController(GameRepository games, GameEventRepository events, MatchService service, RotationService rotations,
                           TacticSystemRepository tactics, MediaRepository media, TeamAccess access) {
        this.games = games;
        this.events = events;
        this.service = service;
        this.rotations = rotations;
        this.tactics = tactics;
        this.media = media;
        this.access = access;
    }

    private Game game(UUID id) {
        return games.findByIdAndDeletedAtIsNull(id).orElseThrow(() -> ApiException.notFound("GAME_NOT_FOUND"));
    }

    private Game writable(UUID id, CurrentUser me) {
        Game g = game(id);
        access.require(me, g.getTeam().getId(), Permission.MATCHES_WRITE);
        return g;
    }

    // ------------------------------------------------------------------ Un match

    @GetMapping("/api/v1/games/{gameId}/stats")
    @Transactional(readOnly = true)
    public MatchStatsView stats(@PathVariable UUID gameId) {
        Game g = game(gameId);
        TeamAccess.Access a = access.require(CurrentUser.get(), g.getTeam().getId(), Permission.TEAM_READ);
        return view(g, a);
    }

    @PutMapping("/api/v1/games/{gameId}/result")
    @Transactional
    public MatchStatsView result(@PathVariable UUID gameId, @RequestBody ResultRequest body) {
        CurrentUser me = CurrentUser.get();
        Game g = writable(gameId, me);
        service.setResult(g, body.ourScore(), body.theirScore(), me.id());
        return view(g, access.require(me, g.getTeam().getId(), Permission.TEAM_READ));
    }

    @PutMapping("/api/v1/games/{gameId}/minutes")
    @Transactional
    public MatchStatsView minutes(@PathVariable UUID gameId, @RequestBody MinutesRequest body) {
        CurrentUser me = CurrentUser.get();
        Game g = writable(gameId, me);
        service.setMinutes(g, body.minutes() == null ? Map.of() : body.minutes(), me.id());
        return view(g, access.require(me, g.getTeam().getId(), Permission.TEAM_READ));
    }

    @PutMapping("/api/v1/games/{gameId}/plan")
    @Transactional
    public MatchStatsView plan(@PathVariable UUID gameId, @RequestBody MatchService.Plan body) {
        CurrentUser me = CurrentUser.get();
        Game g = writable(gameId, me);
        service.setPlan(g, body, me.id());
        return view(g, access.require(me, g.getTeam().getId(), Permission.TEAM_READ));
    }

    @PutMapping("/api/v1/games/{gameId}/video")
    @Transactional
    public MatchStatsView video(@PathVariable UUID gameId, @RequestBody VideoRequest body) {
        CurrentUser me = CurrentUser.get();
        Game g = writable(gameId, me);
        service.setVideo(g, body.mediaId(), me.id());
        return view(g, access.require(me, g.getTeam().getId(), Permission.TEAM_READ));
    }

    @PostMapping("/api/v1/games/{gameId}/events")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public EventView addEvent(@PathVariable UUID gameId, @Valid @RequestBody EventRequest body) {
        CurrentUser me = CurrentUser.get();
        Game g = writable(gameId, me);
        GameEvent e = service.addEvent(g, new GameEvent.Content(body.playerId(), body.type(), body.made(), body.period(), body.videoT(), body.x(), body.y()), me.id());
        return eventView(e);
    }

    @DeleteMapping("/api/v1/game-events/{eventId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void deleteEvent(@PathVariable UUID eventId) {
        CurrentUser me = CurrentUser.get();
        GameEvent e = events.findById(eventId).filter(x -> !x.isDeleted()).orElseThrow(() -> ApiException.notFound("EVENT_NOT_FOUND"));
        writable(e.getGameId(), me);
        service.deleteEvent(e, me.id());
    }

    private static EventView eventView(GameEvent e) {
        return new EventView(e.getId(), e.getPlayerId(), e.getType(), e.getMade(), e.getPeriod(), e.getVideoT(), e.getX(), e.getY());
    }

    private List<PlayerRef> rotationsRoster(Game g) {
        return rotations.roster(g).stream()
                .map(p -> new PlayerRef(p.id(), p.label(), p.firstName(), p.lastName(), p.jerseyNumber(), p.available(), p.unavailableReason())).toList();
    }

    private static String outcome(Integer ours, Integer theirs) {
        if (ours == null || theirs == null) return null;
        return ours > theirs ? "WIN" : ours < theirs ? "LOSS" : "DRAW";
    }

    private MatchStatsView view(Game g, TeamAccess.Access a) {
        boolean ownOnly = !a.allows(Permission.ROSTER_READ);
        UUID own = a.ownPlayerId();
        StatsCatalog c = service.catalog(g);
        List<GameEvent> evs = service.events(g);
        MatchService.Minutes minutes = service.minutes(g);
        MatchService.Box box = MatchService.box(c, evs, minutes.byPlayer());
        Map<UUID, PlayerRef> refs = new LinkedHashMap<>();
        rotationsRoster(g).forEach(r -> refs.put(r.id(), r));

        List<PlayerLine> lines = new ArrayList<>();
        for (StatsEngine.Line l : box.players()) {
            if (ownOnly && !Objects.equals(l.playerId(), own)) continue;
            lines.add(new PlayerLine(refs.get(l.playerId()), l));
        }
        lines.sort((x, y) -> Integer.compare(y.line().get("pts"), x.line().get("pts")));
        int points = box.team().get("pts");
        String check = g.getOurScore() == null ? "NO_SCORE" : evs.isEmpty() ? "NO_EVENTS" : points == g.getOurScore() ? "MATCH" : "MISMATCH";

        MatchService.Plan p = service.plan(g);
        Map<UUID, String> sysNames = new HashMap<>();
        if (!p.offense().isEmpty() || !p.defense().isEmpty()) {
            tactics.findForTeam(g.getTeam().getId()).forEach(t -> sysNames.put(t.getId(), t.getName()));
        }
        boolean played = MatchService.played(g);
        PlanView plan = new PlanView(
                p.offense().stream().filter(sysNames::containsKey).map(id -> new SystemRef(id, sysNames.get(id))).toList(),
                p.defense().stream().filter(sysNames::containsKey).map(id -> new SystemRef(id, sysNames.get(id))).toList(),
                p.objectives().stream().map(o -> StatsEngine.evaluate(o, box.team(), played && !evs.isEmpty())).toList(), p.notes());
        VideoRef video = g.getVideoMediaId() == null ? null : media.findById(g.getVideoMediaId()).filter(m -> !m.isDeleted())
                .map(m -> new VideoRef(m.getId(), m.getTitle(), m.getDurationMs())).orElse(null);
        List<EventView> ev = evs.stream().filter(e -> !ownOnly || Objects.equals(e.getPlayerId(), own)).map(MatchController::eventView).toList();
        List<PlayerRef> roster = ownOnly ? List.of() : new ArrayList<>(refs.values());
        return new MatchStatsView(g.getId(), GameController.view(g, rotations.load(g).saved(), a.allows(Permission.MATCHES_WRITE)), played,
                new Result(g.getOurScore(), g.getTheirScore(), outcome(g.getOurScore(), g.getTheirScore())), points, check, minutes.source(), c,
                roster, lines, box.team(), ev, plan, video, a.allows(Permission.MATCHES_WRITE), ownOnly);
    }

    // ------------------------------------------------------------------ Saison

    @GetMapping("/api/v1/teams/{teamId}/stats/season")
    @Transactional(readOnly = true)
    public SeasonView season(@PathVariable UUID teamId, @RequestParam(required = false) UUID playerId) {
        TeamAccess.Access a = access.require(CurrentUser.get(), teamId, Permission.TEAM_READ);
        boolean ownOnly = !a.allows(Permission.ROSTER_READ);
        UUID own = a.ownPlayerId();
        List<Game> played = games.findForTeam(teamId).stream().filter(MatchService::played).toList();
        StatsCatalog c = played.isEmpty() ? null : service.catalog(played.getFirst());
        Map<UUID, List<GameEvent>> byGame = new HashMap<>();
        if (!played.isEmpty()) {
            events.findForGames(played.stream().map(Game::getId).toList()).forEach(e -> byGame.computeIfAbsent(e.getGameId(), k -> new ArrayList<>()).add(e));
        }
        List<GameSummary> summaries = new ArrayList<>();
        List<StatsEngine.Line> teamLines = new ArrayList<>();
        Map<UUID, List<StatsEngine.Line>> playerLines = new LinkedHashMap<>();
        List<Shot> shots = new ArrayList<>();
        int wins = 0, losses = 0, draws = 0, withStats = 0, scored = 0;
        double ptsFor = 0, ptsAgainst = 0;
        for (Game g : played) {
            List<GameEvent> evs = byGame.getOrDefault(g.getId(), List.of());
            String out = outcome(g.getOurScore(), g.getTheirScore());
            if ("WIN".equals(out)) wins++;
            if ("LOSS".equals(out)) losses++;
            if ("DRAW".equals(out)) draws++;
            if (out != null) { scored++; ptsFor += g.getOurScore(); ptsAgainst += g.getTheirScore(); }
            Integer computed = null;
            Double fg = null;
            if (!evs.isEmpty() && c != null) {
                withStats++;
                MatchService.Box box = MatchService.box(c, evs, service.minutes(g).byPlayer());
                teamLines.add(box.team());
                box.players().forEach(l -> playerLines.computeIfAbsent(l.playerId(), k -> new ArrayList<>()).add(l));
                computed = box.team().get("pts");
                fg = c.fieldGoal() == null ? null : box.team().pct().get(c.fieldGoal().code() + "_pct");
                for (GameEvent e : evs) {
                    if (e.getX() == null || e.getMade() == null) continue;
                    if (ownOnly && !Objects.equals(e.getPlayerId(), own)) continue;
                    if (playerId != null && !playerId.equals(e.getPlayerId())) continue;
                    shots.add(new Shot(g.getId(), e.getPlayerId(), e.getType(), e.getMade(), e.getX(), e.getY()));
                }
            }
            summaries.add(new GameSummary(g.getId(), g.getDate(), g.getOpponent().getName(), g.isHome(), g.getOurScore(), g.getTheirScore(), out,
                    computed, fg, evs.size()));
        }
        StatsEngine.Line team = c == null ? null : StatsEngine.sum(c, null, null, teamLines);
        Map<String, Double> averages = team == null ? Map.of() : averages(c, team, withStats);
        List<StatsEngine.Assessment> assessment = team == null ? List.of() : StatsEngine.assess(c, team, withStats);

        Map<UUID, PlayerRef> refs = new LinkedHashMap<>();
        if (!played.isEmpty()) rotationsRoster(played.getFirst()).forEach(r -> refs.put(r.id(), r));
        List<SeasonPlayer> players = new ArrayList<>();
        for (Map.Entry<UUID, List<StatsEngine.Line>> e : playerLines.entrySet()) {
            if (ownOnly && !Objects.equals(e.getKey(), own)) continue;
            List<StatsEngine.Line> ls = e.getValue();
            Integer min = ls.stream().allMatch(l -> l.minutes() == null) ? null : ls.stream().mapToInt(l -> l.minutes() == null ? 0 : l.minutes()).sum();
            StatsEngine.Line tot = StatsEngine.sum(c, e.getKey(), min, ls);
            Map<String, Double> avg = averages(c, tot, ls.size());
            if (min != null) avg.put("min", Math.round(10.0 * min / ls.size()) / 10.0);
            players.add(new SeasonPlayer(refs.get(e.getKey()), ls.size(), tot, avg));
        }
        players.sort((x, y) -> Double.compare(y.averages().getOrDefault("pts", 0.0), x.averages().getOrDefault("pts", 0.0)));
        return new SeasonView(c, summaries, new Record(wins, losses, draws), withStats, ownOnly ? null : team, ownOnly ? Map.of() : averages,
                ownOnly ? List.of() : assessment, players, shots, scored == 0 ? null : Math.round(10 * ptsFor / scored) / 10.0,
                scored == 0 ? null : Math.round(10 * ptsAgainst / scored) / 10.0, ownOnly);
    }

    /** Moyennes par match : valeurs entières divisées par le nombre de matchs, pourcentages sur les cumuls. */
    static Map<String, Double> averages(StatsCatalog c, StatsEngine.Line l, int games) {
        Map<String, Double> out = new LinkedHashMap<>();
        if (games == 0) return out;
        for (Map.Entry<String, Integer> e : l.values().entrySet()) out.put(e.getKey(), Math.round(10.0 * e.getValue() / games) / 10.0);
        l.pct().forEach((k, v) -> { if (v != null) out.put(k, v); });
        return out;
    }
}
