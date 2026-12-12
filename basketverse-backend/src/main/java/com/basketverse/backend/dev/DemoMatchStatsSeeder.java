package com.basketverse.backend.dev;

import com.basketverse.backend.game.Game;
import com.basketverse.backend.game.GameEvent;
import com.basketverse.backend.game.GameEventRepository;
import com.basketverse.backend.game.GameRepository;
import com.basketverse.backend.game.MatchService;
import com.basketverse.backend.game.Opponent;
import com.basketverse.backend.game.OpponentRepository;
import com.basketverse.backend.rotation.RotationModel.Candidate;
import com.basketverse.backend.rotation.RotationService;
import com.basketverse.backend.sport.ProfileCodes;
import com.basketverse.backend.stats.StatsCatalog;
import com.basketverse.backend.stats.StatsEngine;
import com.basketverse.backend.tactic.TacticSystem;
import com.basketverse.backend.tactic.TacticSystemRepository;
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
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;

/**
 * Matchs joués de démonstration (F-MAT) : trois rencontres avec feuille de statistiques saisie (tirs placés sur le
 * terrain, rebonds, passes…), temps de jeu, score officiel égal aux points calculés, plan de match et objectifs.
 */
@Component
@Order(8)
@ConditionalOnProperty(name = "basketverse.demo-data.enabled", havingValue = "true")
public class DemoMatchStatsSeeder implements ApplicationRunner {

    private final TeamRepository teams;
    private final GameRepository games;
    private final OpponentRepository opponents;
    private final GameEventRepository events;
    private final MatchService matches;
    private final RotationService rotations;
    private final ProfileCodes codes;
    private final TacticSystemRepository tactics;
    private final AppUserRepository users;

    public DemoMatchStatsSeeder(TeamRepository teams, GameRepository games, OpponentRepository opponents, GameEventRepository events,
                                MatchService matches, RotationService rotations, ProfileCodes codes, TacticSystemRepository tactics, AppUserRepository users) {
        this.teams = teams;
        this.games = games;
        this.opponents = opponents;
        this.events = events;
        this.matches = matches;
        this.rotations = rotations;
        this.codes = codes;
        this.tactics = tactics;
        this.users = users;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        Team team = teams.findAll().stream().filter(t -> !t.isDeleted() && DemoDataSeeder.TEAM_NAME.equals(t.getName())).findFirst().orElse(null);
        if (team == null) return;
        LocalDate today = LocalDate.now();
        if (games.findForTeam(team.getId()).stream().anyMatch(g -> g.getDate().isBefore(today))) return;
        UUID coach = users.findByEmail("coach@basketverse.local").map(AppUser::getId).orElse(null);
        List<TacticSystem> systems = tactics.findForTeam(team.getId());
        Object[][] fixtures = {
                {"Panthères de Yamoussoukro", 20, true, 64},
                {"Aigles de Daloa", 13, false, 71},
                {"Requins de San Pedro", 6, true, 66},
        };
        int seed = 11;
        for (Object[] fx : fixtures) {
            Game g = game(team, coach, (String) fx[0], today.minusDays((Integer) fx[1]), (Boolean) fx[2]);
            fill(g, new Random(seed++), (Integer) fx[3], coach, systems);
        }
    }

    private Game game(Team team, UUID coach, String opponent, LocalDate date, boolean home) {
        Instant now = Instant.now();
        Opponent o = opponents.findByName(team.getId(), opponent).orElseGet(() -> opponents.save(new Opponent(team, opponent, now)));
        Game g = new Game(team, coach, now);
        g.apply(new Game.Header(o, date, LocalTime.of(16, 0), home ? "Palais des sports de Treichville" : "Salle omnisports", home, "Championnat U18", null), now);
        return games.save(g);
    }

    private void fill(Game g, Random r, int theirScore, UUID coach, List<TacticSystem> systems) {
        StatsCatalog c = matches.catalog(g);
        ProfileCodes.FieldSize size = codes.fieldSize(g.getTeam());
        List<Candidate> available = rotations.candidates(g).stream().filter(Candidate::available).toList();
        Map<UUID, Integer> minutes = new LinkedHashMap<>();
        int[] plan = {32, 30, 30, 28, 30, 12, 10, 10, 10, 8};
        for (int i = 0; i < Math.min(plan.length, available.size()); i++) minutes.put(available.get(i).id(), plan[i]);
        Instant t = Instant.now();
        List<GameEvent> out = new ArrayList<>();
        int period = 1;
        for (Map.Entry<UUID, Integer> e : minutes.entrySet()) {
            double share = e.getValue() / 30.0;
            UUID p = e.getKey();
            shots(out, g, p, "fg2", (int) Math.round((5 + r.nextInt(4)) * share), 0.5, r, c, size, coach, t);
            shots(out, g, p, "fg3", (int) Math.round((2 + r.nextInt(3)) * share), 0.34, r, c, size, coach, t);
            for (int i = 0, n = (int) Math.round((1 + r.nextInt(3)) * share); i < n; i++) {
                out.add(event(g, p, "ft", r.nextDouble() < 0.72, null, null, 1 + r.nextInt(4), coach, t));
            }
            counter(out, g, p, "oreb", r.nextInt(3), share, coach, t, r);
            counter(out, g, p, "dreb", 1 + r.nextInt(5), share, coach, t, r);
            counter(out, g, p, "ast", r.nextInt(5), share, coach, t, r);
            counter(out, g, p, "stl", r.nextInt(3), share, coach, t, r);
            counter(out, g, p, "blk", r.nextInt(2), share, coach, t, r);
            counter(out, g, p, "tov", r.nextInt(3), share, coach, t, r);
            counter(out, g, p, "pf", 1 + r.nextInt(3), share, coach, t, r);
            period = period % 4 + 1;
        }
        events.saveAll(out);
        int points = MatchService.box(c, out, minutes).team().get("pts");
        g.setResult(points, theirScore, Instant.now());
        g.setMinutes(new tools.jackson.databind.ObjectMapper().writeValueAsString(minutes), Instant.now());
        List<UUID> offense = systems.stream().filter(s -> s.getCategory() == TacticSystem.Category.OFFENSE).limit(2).map(TacticSystem::getId).toList();
        List<UUID> defense = systems.stream().filter(s -> s.getCategory() == TacticSystem.Category.DEFENSE).limit(1).map(TacticSystem::getId).toList();
        matches.setPlan(g, new MatchService.Plan(offense, defense, List.of(
                new StatsEngine.Objective("Au plus 12 pertes de balle", "tov", StatsEngine.Comparator.LTE, 12),
                new StatsEngine.Objective("Au moins 15 passes décisives", "ast", StatsEngine.Comparator.GTE, 15),
                new StatsEngine.Objective("Au moins 70 % aux lancers francs", "ft_pct", StatsEngine.Comparator.GTE, 70)),
                "Défense forte sur le porteur, courir en contre-attaque après chaque rebond défensif."), coach);
    }

    /** Tirs placés sur le terrain (attaque vers le panier de droite) : la valeur suit la position, comme à la saisie. */
    private void shots(List<GameEvent> out, Game g, UUID p, String kind, int n, double success, Random r, StatsCatalog c,
                       ProfileCodes.FieldSize size, UUID coach, Instant t) {
        double L = size.lengthM(), W = size.widthM(), rimX = L - 1.575;
        for (int i = 0; i < n; i++) {
            double angle = (r.nextDouble() - 0.5) * Math.PI * 0.95;
            double dist = kind.equals("fg3") ? 7.0 + r.nextDouble() * 1.2 : 0.6 + Math.pow(r.nextDouble(), 0.7) * 5.4;
            double px = Math.min(L - 0.2, rimX - Math.cos(angle) * dist);
            double pz = Math.max(0.3, Math.min(W - 0.3, W / 2 + Math.sin(angle) * dist));
            double x = px / L, y = pz / W;
            String type = StatsEngine.classifyShot(c, x, y, L, W);
            out.add(event(g, p, type, r.nextDouble() < success, x, y, 1 + r.nextInt(4), coach, t));
        }
    }

    private void counter(List<GameEvent> out, Game g, UUID p, String type, int base, double share, UUID coach, Instant t, Random r) {
        for (int i = 0, n = (int) Math.round(base * share); i < n; i++) out.add(event(g, p, type, null, null, null, 1 + r.nextInt(4), coach, t));
    }

    private GameEvent event(Game g, UUID p, String type, Boolean made, Double x, Double y, int period, UUID coach, Instant t) {
        return new GameEvent(g.getId(), new GameEvent.Content(p, type, made, period, null, x, y), coach, t);
    }
}
