package com.basketverse.backend.dev;

import com.basketverse.backend.game.Game;
import com.basketverse.backend.game.GameRepository;
import com.basketverse.backend.game.Opponent;
import com.basketverse.backend.game.OpponentRepository;
import com.basketverse.backend.player.Player;
import com.basketverse.backend.player.PlayerRepository;
import com.basketverse.backend.rotation.RotationEngine;
import com.basketverse.backend.rotation.RotationModel.Candidate;
import com.basketverse.backend.rotation.RotationModel.Format;
import com.basketverse.backend.rotation.RotationModel.PositionRule;
import com.basketverse.backend.rotation.RotationModel.Settings;
import com.basketverse.backend.rotation.RotationService;
import com.basketverse.backend.team.Team;
import com.basketverse.backend.team.TeamRepository;
import com.basketverse.backend.user.AppUser;
import com.basketverse.backend.user.AppUserRepository;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Calendrier de démonstration : les 82 matchs de saison régulière des Warriors (dates et heures en GMT, salle, adversaire,
 * score des matchs joués). Le prochain match reçoit une rotation proposée par le moteur à partir de contraintes
 * réalistes : titulaires du dernier match, remplaçants par poste, un meneur et un pivot toujours sur le terrain.
 */
@Component
@Order(7)
@ConditionalOnProperty(name = "basketverse.demo-data.enabled", havingValue = "true")
public class DemoGameSeeder implements ApplicationRunner {

    public static final String COMPETITION = "NBA, saison régulière";

    private final TeamRepository teams;
    private final PlayerRepository players;
    private final GameRepository games;
    private final OpponentRepository opponents;
    private final RotationService rotations;
    private final AppUserRepository users;

    public DemoGameSeeder(TeamRepository teams, PlayerRepository players, GameRepository games, OpponentRepository opponents,
                          RotationService rotations, AppUserRepository users) {
        this.teams = teams;
        this.players = players;
        this.games = games;
        this.opponents = opponents;
        this.rotations = rotations;
        this.users = users;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        Team team = teams.findAll().stream().filter(t -> !t.isDeleted() && DemoDataSeeder.TEAM_NAME.equals(t.getName())).findFirst().orElse(null);
        if (team == null || !games.findForTeam(team.getId()).isEmpty()) return;
        UUID coach = users.findByEmail("coach@basketverse.local").map(AppUser::getId).orElse(null);
        Instant now = Instant.now();
        DemoTeamData data = DemoTeamData.load();
        LocalDate today = LocalDate.now();
        Game next = null;
        for (DemoTeamData.GameInfo gi : data.games()) {
            LocalDate date = LocalDate.parse(gi.dateUtc());
            String place = gi.venue() == null ? null : gi.city() == null ? gi.venue() : gi.venue() + ", " + gi.city();
            Game g = game(team, coach, now, gi.opponent(), date, LocalTime.parse(gi.timeUtc()), place, gi.home());
            if (next == null && !gi.completed() && !date.isBefore(today)) next = g;
        }
        if (next != null) rotation(team, next, data, coach);
    }

    /** Rotation du prochain match : cinq de départ du dernier match, deux remplaçants par poste parmi les joueurs disponibles. */
    private void rotation(Team team, Game game, DemoTeamData data, UUID coach) {
        Map<Integer, UUID> byNumber = players.findByTeamIdAndDeletedAtIsNullOrderByJerseyNumberAsc(team.getId()).stream()
                .filter(p -> p.getJerseyNumber() != null).collect(Collectors.toMap(Player::getJerseyNumber, Player::getId));
        List<Candidate> roster = rotations.candidates(game);
        java.util.Set<UUID> available = roster.stream().filter(Candidate::available).map(Candidate::id).collect(Collectors.toSet());
        Map<String, Integer> numberByEspn = data.players().stream().filter(p -> p.number() != null)
                .collect(Collectors.toMap(DemoTeamData.PlayerInfo::espnId, DemoTeamData.PlayerInfo::number));
        List<UUID> starters = new java.util.ArrayList<>(data.lastStarters().stream().map(numberByEspn::get).filter(java.util.Objects::nonNull)
                .map(byNumber::get).filter(available::contains).toList());
        // Titulaire indisponible : le remplaçant le plus utilisé prend sa place
        for (DemoTeamData.PlayerInfo p : data.players()) {
            if (starters.size() >= 5) break;
            UUID id = p.number() == null ? null : byNumber.get(p.number());
            if (id != null && available.contains(id) && !starters.contains(id)) starters.add(id);
        }
        Map<String, List<UUID>> bench = new LinkedHashMap<>();
        for (String pos : List.of("pg", "sg", "sf", "pf", "c")) {
            bench.put(pos, data.players().stream()
                    .filter(p -> p.number() != null && java.util.Arrays.asList(DemoTeamData.positions(p)).contains(pos))
                    .map(p -> byNumber.get(p.number())).filter(id -> id != null && available.contains(id) && !starters.contains(id))
                    .limit(2).toList());
        }
        Map<UUID, Integer> targets = new LinkedHashMap<>();
        for (int i = 0; i < Math.min(3, starters.size()); i++) targets.put(starters.get(i), 30);
        Settings st = new Settings(starters, bench, targets, 2, List.of(), List.of(new PositionRule("pg", 1), new PositionRule("c", 1)), 8);
        Format f = rotations.format(game);
        RotationEngine.Proposal p = RotationEngine.propose(f, roster, st);
        rotations.save(game, new RotationService.Document(st, p.blocked() ? List.of() : p.planned(), List.of()), null, coach);
    }

    private Game game(Team team, UUID coach, Instant now, String opponent, LocalDate date, LocalTime time, String place, boolean home) {
        Opponent o = opponents.findByName(team.getId(), opponent).orElseGet(() -> opponents.save(new Opponent(team, opponent, now)));
        Game g = new Game(team, coach, now);
        g.apply(new Game.Header(o, date, time, place, home, COMPETITION, null), now);
        return games.save(g);
    }
}
