package com.basketverse.backend.dashboard;

import com.basketverse.backend.common.CurrentUser;
import com.basketverse.backend.player.Player;
import com.basketverse.backend.player.PlayerController;
import com.basketverse.backend.player.PlayerPosition;
import com.basketverse.backend.player.PlayerRepository;
import com.basketverse.backend.player.PlayerService;
import com.basketverse.backend.player.PlayerUnavailability;
import com.basketverse.backend.team.Permission;
import com.basketverse.backend.team.TeamAccess;
import com.basketverse.backend.team.TeamRepository;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;
import com.basketverse.backend.tactic.TacticSystem;
import com.basketverse.backend.tactic.TacticSystemRepository;
import tools.jackson.databind.ObjectMapper;

import com.basketverse.backend.training.ExerciseAssignment;
import com.basketverse.backend.training.ExerciseAssignmentRepository;
import com.basketverse.backend.training.TrainingSessionRepository;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import com.basketverse.backend.evaluation.EvaluationService;
import com.basketverse.backend.sport.ProfileCodes;
import com.basketverse.backend.team.Team;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Tableau de bord principal (§5.10), adapté au rôle connecté. Tous les indicateurs sont calculés
 * ici, jamais dans les clients (§7.1).
 *
 * <ul>
 *   <li>Encadrement : synthèse de l'effectif, couverture des postes, joueurs indisponibles ;</li>
 *   <li>Joueur : uniquement sa propre fiche (R-05).</li>
 * </ul>
 * Les indicateurs des modules pas encore livrés (matchs, évaluations) sont
 * listés dans {@code pendingModules} : l'interface les affiche comme données de démonstration.
 */
@RestController
public class DashboardController {

    /** Seuil par défaut si le profil de sport ne le précise pas. */
    static final int DEFAULT_MIN_PER_POSITION = 2;

    /** Modules encore en données de démonstration : aucun depuis la saisie des matchs (F-MAT). */
    public static final List<String> PENDING_MODULES = List.of();

    public record PlayerBrief(UUID id, String firstName, String lastName, Integer jerseyNumber) {}

    /**
     * Couverture d'un poste par les joueurs disponibles : {@code main} au poste principal,
     * {@code versatile} au poste secondaire (polyvalence, F-EFF-03).
     */
    public record PositionCoverage(String code, String label, int main, int versatile, boolean understaffed) {}

    public record RosterSummary(int total, int starters, int substitutes, int unavailable, int minPerPosition,
                                List<PositionCoverage> positions, List<PlayerBrief> unavailablePlayers) {}

    /** {@code scope} vaut TEAM (encadrement) ou PLAYER (joueur : roster nul, me renseigné). */
    /** Systèmes de l'équipe les plus récemment modifiés (l'historique d'utilisation viendra avec F-SYS-05). */
    public record RecentSystem(UUID id, String name, TacticSystem.Category category) {}

    /** Prochaine séance (F-ENT-01), durée calculée. */
    public record NextSession(UUID id, LocalDate date, LocalTime startTime, String title, String place, int totalMinutes) {}

    /** Exercice assigné (F-ENT-04) : celui du joueur connecté, ou ceux de l'équipe pour l'encadrement. */
    public record AssignedDrill(UUID id, String exerciseName, String playerName, LocalDate dueDate, boolean done, boolean overdue,
                                List<String> skills) {}

    public record DashboardView(String scope, RosterSummary roster, PlayerController.PlayerView me, List<RecentSystem> recentSystems,
                                NextSession nextSession, List<AssignedDrill> assignments, int pendingAssignments,
                                List<String> pendingModules, Progress progress, NextGame nextGame, List<ResultItem> results, SeasonSummary season) {}

    /** Derniers résultats officiels (F-MAT-01). */
    public record ResultItem(UUID gameId, LocalDate date, String opponent, boolean home, Integer ourScore, Integer theirScore, String outcome) {}

    /** Saison (F-MAT-04, R-06) : bilan, points pour et contre, forces et faiblesses ; joueur : ses moyennes. */
    public record SeasonSummary(int wins, int losses, int draws, Double pointsFor, Double pointsAgainst, int gamesWithStats,
                                List<com.basketverse.backend.stats.StatsEngine.Assessment> strengths,
                                List<com.basketverse.backend.stats.StatsEngine.Assessment> weaknesses, Map<String, Double> playerAverages) {}

    /** Prochain match (F-MAT-01) et état de sa rotation (F-ROT). */
    public record NextGame(UUID id, LocalDate date, LocalTime startTime, String opponent, boolean home, String place, String competition,
                           boolean hasRotation) {}

    /** Progression (F-SUI) : niveau moyen, évolution, courbe ; pour l'encadrement, les dernières évaluations de l'équipe. */
    public record Progress(Double overall, Double delta, List<ProgressPoint> series, List<EvaluationService.LatestEvaluation> latest) {}

    public record ProgressPoint(LocalDate date, double value) {}

    private final PlayerRepository players;
    private final PlayerService service;
    private final TeamRepository teams;
    private final TeamAccess access;
    private final ObjectMapper json;
    private final TacticSystemRepository systems;
    private final TrainingSessionRepository sessions;
    private final ExerciseAssignmentRepository assignmentsRepo;
    private final EvaluationService evaluations;
    private final ProfileCodes codes;
    private final com.basketverse.backend.game.GameRepository games;
    private final com.basketverse.backend.rotation.RotationPlanRepository rotations;
    private final com.basketverse.backend.game.MatchController matches;

    public DashboardController(PlayerRepository players, PlayerService service, TeamRepository teams, TeamAccess access, ObjectMapper json,
                               TacticSystemRepository systems, TrainingSessionRepository sessions, ExerciseAssignmentRepository assignmentsRepo,
                               EvaluationService evaluations, ProfileCodes codes, com.basketverse.backend.game.GameRepository games,
                               com.basketverse.backend.rotation.RotationPlanRepository rotations,
                               com.basketverse.backend.game.MatchController matches) {
        this.matches = matches;
        this.games = games;
        this.rotations = rotations;
        this.evaluations = evaluations;
        this.codes = codes;
        this.systems = systems;
        this.sessions = sessions;
        this.assignmentsRepo = assignmentsRepo;
        this.players = players;
        this.service = service;
        this.teams = teams;
        this.access = access;
        this.json = json;
    }

    @GetMapping("/api/v1/teams/{teamId}/dashboard")
    @Transactional(readOnly = true)
    public DashboardView dashboard(@PathVariable UUID teamId) {
        TeamAccess.Access a = access.require(CurrentUser.get(), teamId, Permission.TEAM_READ);
        List<Player> roster = players.findByTeamIdAndDeletedAtIsNullOrderByJerseyNumberAsc(teamId);
        Map<UUID, PlayerUnavailability> active = service.activeUnavailabilities(teamId);
        if (!a.allows(Permission.ROSTER_READ)) {
            PlayerController.PlayerView me = roster.stream().filter(p -> a.canReadPlayer(p.getId()))
                    .findFirst().map(p -> PlayerController.view(p, active.get(p.getId()), service.today())).orElse(null);
            List<ExerciseAssignment> mine = a.ownPlayerId() == null ? List.of() : assignmentsRepo.findForPlayer(a.ownPlayerId());
            return new DashboardView("PLAYER", null, me, recent(teamId), next(teamId), drills(mine, roster, 5),
                    (int) mine.stream().filter(x -> x.getStatus() == ExerciseAssignment.Status.ASSIGNED).count(), PENDING_MODULES,
                    playerProgress(teamId, a.ownPlayerId()), nextGame(teamId), results(teamId), season(teamId));
        }
        JsonNode profile = teams.findById(teamId).map(t -> json.readTree(t.getSportProfile().getConfig())).orElse(null);
        List<ExerciseAssignment> all = assignmentsRepo.findForTeam(teamId);
        return new DashboardView("TEAM", summarize(roster, profile, active.keySet()), null, recent(teamId), next(teamId),
                drills(all.stream().filter(x -> x.getStatus() == ExerciseAssignment.Status.ASSIGNED).toList(), roster, 4),
                (int) all.stream().filter(x -> x.getStatus() == ExerciseAssignment.Status.ASSIGNED).count(), PENDING_MODULES,
                teamProgress(teamId, roster), nextGame(teamId), results(teamId), season(teamId));
    }

    private Progress playerProgress(UUID teamId, UUID playerId) {
        if (playerId == null) return null;
        Team team = teams.findById(teamId).orElseThrow();
        EvaluationService.PlayerSnapshot snap = evaluations.playerSnapshot(team, playerId);
        return new Progress(snap.overall(), snap.delta(), snap.series().stream().map(p -> new ProgressPoint(p.date(), p.overall())).toList(), List.of());
    }

    private Progress teamProgress(UUID teamId, List<Player> roster) {
        Team team = teams.findById(teamId).orElseThrow();
        List<ProgressPoint> weekly = evaluations.teamWeekly(teamId).stream().map(p -> new ProgressPoint(p.date(), p.overall())).toList();
        Double overall = weekly.isEmpty() ? null : weekly.getLast().value();
        Double delta = weekly.size() < 2 ? null : Math.round((weekly.getLast().value() - weekly.getFirst().value()) * 10) / 10.0;
        return new Progress(overall, delta, weekly, evaluations.latestEvaluations(teamId, roster, List.copyOf(codes.skills(team).keySet()), 5));
    }

    private List<ResultItem> results(UUID teamId) {
        List<ResultItem> out = new java.util.ArrayList<>();
        for (com.basketverse.backend.game.MatchController.GameSummary g : matches.season(teamId, null).games().reversed()) {
            if (g.outcome() == null) continue;
            out.add(new ResultItem(g.gameId(), g.date(), g.opponent(), g.home(), g.ourScore(), g.theirScore(), g.outcome()));
            if (out.size() == 5) break;
        }
        return out;
    }

    private SeasonSummary season(UUID teamId) {
        com.basketverse.backend.game.MatchController.SeasonView v = matches.season(teamId, null);
        if (v.games().isEmpty()) return null;
        var strengths = v.assessment().stream().filter(x -> x.level().equals("STRENGTH")).limit(3).toList();
        var weaknesses = v.assessment().stream().filter(x -> x.level().equals("WEAKNESS")).limit(3).toList();
        Map<String, Double> mine = v.ownOnly() && !v.players().isEmpty() ? v.players().getFirst().averages() : null;
        return new SeasonSummary(v.record().wins(), v.record().losses(), v.record().draws(), v.pointsFor(), v.pointsAgainst(), v.gamesWithStats(),
                strengths, weaknesses, mine);
    }

    private NextGame nextGame(UUID teamId) {
        return games.findUpcoming(teamId, service.today()).stream().findFirst()
                .map(g -> new NextGame(g.getId(), g.getDate(), g.getStartTime(), g.getOpponent().getName(), g.isHome(), g.getPlace(),
                        g.getCompetition(), rotations.existsById(g.getId()))).orElse(null);
    }

    private NextSession next(UUID teamId) {
        LocalDate today = service.today();
        return sessions.findFrom(teamId, today).stream().findFirst()
                .map(s -> new NextSession(s.getId(), s.getDate(), s.getStartTime(), s.getTitle(), s.getPlace(), s.totalMinutes())).orElse(null);
    }

    private List<AssignedDrill> drills(List<ExerciseAssignment> list, List<Player> roster, int limit) {
        LocalDate today = service.today();
        return list.stream().limit(limit).map(x -> {
            String who = roster.stream().filter(p -> p.getId().equals(x.getPlayerId())).findFirst()
                    .map(p -> p.getFirstName() + " " + p.getLastName()).orElse("?");
            boolean done = x.getStatus() == ExerciseAssignment.Status.DONE;
            return new AssignedDrill(x.getId(), x.getExercise().content().name(), who, x.getDueDate(), done,
                    !done && x.getDueDate() != null && x.getDueDate().isBefore(today), x.getExercise().content().skills().stream().sorted().toList());
        }).toList();
    }

    private List<RecentSystem> recent(UUID teamId) {
        return systems.findForTeam(teamId).stream().limit(4).map(t -> new RecentSystem(t.getId(), t.getName(), t.getCategory())).toList();
    }

    /** Règles de synthèse ; un joueur absent aujourd'hui compte comme indisponible (F-EFF-04). */
    static RosterSummary summarize(List<Player> roster, JsonNode profile, Set<UUID> absentToday) {
        int starters = 0, substitutes = 0, unavailable = 0;
        List<PlayerBrief> out = new ArrayList<>();
        for (Player p : roster) {
            switch (PlayerService.effectiveStatus(p, absentToday.contains(p.getId()))) {
                case STARTER -> starters++;
                case SUBSTITUTE -> substitutes++;
                case UNAVAILABLE -> {
                    unavailable++;
                    out.add(new PlayerBrief(p.getId(), p.getFirstName(), p.getLastName(), p.getJerseyNumber()));
                }
            }
        }
        int min = profile == null ? DEFAULT_MIN_PER_POSITION : profile.path("minPlayersPerPosition").asInt(DEFAULT_MIN_PER_POSITION);
        List<PositionCoverage> positions = new ArrayList<>();
        if (profile != null) {
            for (JsonNode pos : profile.path("positions")) {
                String code = pos.path("code").asText();
                int main = 0, versatile = 0;
                for (Player p : roster) {
                    if (PlayerService.effectiveStatus(p, absentToday.contains(p.getId())) == Player.Status.UNAVAILABLE) continue;
                    for (PlayerPosition pp : p.getPositions()) {
                        if (!pp.getPositionCode().equals(code)) continue;
                        if (pp.isMain()) main++;
                        else versatile++;
                    }
                }
                positions.add(new PositionCoverage(code, pos.path("label").asText(code), main, versatile, main < min));
            }
        }
        out.sort(Comparator.comparing(PlayerBrief::jerseyNumber, Comparator.nullsLast(Comparator.naturalOrder())));
        return new RosterSummary(roster.size(), starters, substitutes, unavailable, min, positions, out);
    }
}
