package com.basketverse.backend.dev;

import com.basketverse.backend.game.Game;
import com.basketverse.backend.game.GameEvent;
import com.basketverse.backend.game.GameEventRepository;
import com.basketverse.backend.game.GameRepository;
import com.basketverse.backend.game.MatchService;
import com.basketverse.backend.player.Player;
import com.basketverse.backend.player.PlayerRepository;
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
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;

/**
 * Feuilles de match de démonstration (F-MAT) : pour chaque match joué des Warriors, les statistiques réelles de chaque
 * joueur (tirs à 2 et 3 points, lancers francs, rebonds, passes, interceptions, contres, pertes, fautes) deviennent des
 * événements ; les points calculés égalent donc le score officiel. Les tirs sont placés sur le terrain dans la zone
 * qui correspond à leur valeur (les positions exactes ne font pas partie des données publiques utilisées).
 */
@Component
@Order(8)
@ConditionalOnProperty(name = "basketverse.demo-data.enabled", havingValue = "true")
public class DemoMatchStatsSeeder implements ApplicationRunner {

    private final TeamRepository teams;
    private final GameRepository games;
    private final GameEventRepository events;
    private final MatchService matches;
    private final ProfileCodes codes;
    private final TacticSystemRepository tactics;
    private final AppUserRepository users;
    private final PlayerRepository players;

    public DemoMatchStatsSeeder(TeamRepository teams, GameRepository games, GameEventRepository events, MatchService matches,
                                ProfileCodes codes, TacticSystemRepository tactics, AppUserRepository users, PlayerRepository players) {
        this.teams = teams;
        this.games = games;
        this.events = events;
        this.matches = matches;
        this.codes = codes;
        this.tactics = tactics;
        this.users = users;
        this.players = players;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        Team team = teams.findAll().stream().filter(t -> !t.isDeleted() && DemoDataSeeder.TEAM_NAME.equals(t.getName())).findFirst().orElse(null);
        if (team == null) return;
        List<Game> all = games.findForTeam(team.getId());
        if (all.stream().anyMatch(g -> g.getOurScore() != null)) return;
        UUID coach = users.findByEmail("coach@basketverse.local").map(AppUser::getId).orElse(null);
        List<TacticSystem> systems = tactics.findForTeam(team.getId());
        DemoTeamData data = DemoTeamData.load();
        Map<Integer, UUID> byNumber = new HashMap<>();
        for (Player p : players.findByTeamIdAndDeletedAtIsNullOrderByJerseyNumberAsc(team.getId())) {
            if (p.getJerseyNumber() != null) byNumber.put(p.getJerseyNumber(), p.getId());
        }
        Map<String, UUID> byEspn = new HashMap<>();
        for (DemoTeamData.PlayerInfo p : data.players()) {
            if (p.number() != null && byNumber.containsKey(p.number())) byEspn.put(p.espnId(), byNumber.get(p.number()));
        }
        int seed = 2026;
        for (DemoTeamData.GameInfo gi : data.games()) {
            if (!gi.completed() || gi.box() == null) continue;
            LocalDate date = LocalDate.parse(gi.dateUtc());
            Game g = all.stream().filter(x -> x.getDate().equals(date) && x.getOpponent().getName().equals(gi.opponent())).findFirst().orElse(null);
            if (g != null) fill(g, gi, byEspn, new Random(seed++), coach, systems);
        }
    }

    private void fill(Game g, DemoTeamData.GameInfo gi, Map<String, UUID> byEspn, Random r, UUID coach, List<TacticSystem> systems) {
        StatsCatalog c = matches.catalog(g);
        ProfileCodes.FieldSize size = codes.fieldSize(g.getTeam());
        Map<UUID, Integer> minutes = new LinkedHashMap<>();
        Instant t = Instant.now();
        List<GameEvent> out = new ArrayList<>();
        for (DemoTeamData.BoxLine b : gi.box()) {
            UUID p = byEspn.get(b.espnId());
            if (p == null) continue;
            minutes.put(p, b.min());
            shots(out, g, p, "fg2", b.fg2(), r, c, size, coach, t);
            shots(out, g, p, "fg3", b.fg3(), r, c, size, coach, t);
            for (int i = 0; i < b.ft()[1]; i++) out.add(event(g, p, "ft", i < b.ft()[0], null, null, 1 + r.nextInt(4), coach, t));
            counter(out, g, p, "oreb", b.oreb(), coach, t, r);
            counter(out, g, p, "dreb", b.dreb(), coach, t, r);
            counter(out, g, p, "ast", b.ast(), coach, t, r);
            counter(out, g, p, "stl", b.stl(), coach, t, r);
            counter(out, g, p, "blk", b.blk(), coach, t, r);
            counter(out, g, p, "tov", b.tov(), coach, t, r);
            counter(out, g, p, "pf", b.pf(), coach, t, r);
        }
        events.saveAll(out);
        g.setResult(gi.ourScore(), gi.theirScore(), Instant.now());
        g.setMinutes(new tools.jackson.databind.ObjectMapper().writeValueAsString(minutes), Instant.now());
        List<UUID> offense = systems.stream().filter(s -> s.getCategory() == TacticSystem.Category.OFFENSE).limit(2).map(TacticSystem::getId).toList();
        List<UUID> defense = systems.stream().filter(s -> s.getCategory() == TacticSystem.Category.DEFENSE).limit(1).map(TacticSystem::getId).toList();
        matches.setPlan(g, new MatchService.Plan(offense, defense, List.of(
                new StatsEngine.Objective("Au plus 14 pertes de balle", "tov", StatsEngine.Comparator.LTE, 14),
                new StatsEngine.Objective("Au moins 28 passes décisives", "ast", StatsEngine.Comparator.GTE, 28),
                new StatsEngine.Objective("Au moins 37 % à 3 points", "fg3_pct", StatsEngine.Comparator.GTE, 37)),
                "Jeu sans ballon et écrans pour les shooteurs, défense agressive sur le porteur, courir après chaque rebond défensif."), coach);
    }

    /**
     * Tirs placés sur le terrain (attaque vers le panier de droite) : {@code ma[0]} réussis sur {@code ma[1]} tentés,
     * chaque position tirée au hasard jusqu'à tomber dans la zone de la bonne valeur, comme à la saisie.
     */
    private void shots(List<GameEvent> out, Game g, UUID p, String kind, int[] ma, Random r, StatsCatalog c,
                       ProfileCodes.FieldSize size, UUID coach, Instant t) {
        double L = size.lengthM(), W = size.widthM(), rimX = L - 1.575;
        for (int i = 0; i < ma[1]; i++) {
            double x = 0, y = 0;
            for (int tries = 0; tries < 40; tries++) {
                double angle = (r.nextDouble() - 0.5) * Math.PI * 0.95;
                double dist = kind.equals("fg3") ? 7.4 + r.nextDouble() * 1.4 : 0.6 + Math.pow(r.nextDouble(), 0.7) * 5.0;
                double px = Math.min(L - 0.2, rimX - Math.cos(angle) * dist);
                double pz = Math.max(0.3, Math.min(W - 0.3, W / 2 + Math.sin(angle) * dist));
                x = px / L;
                y = pz / W;
                if (kind.equals(StatsEngine.classifyShot(c, x, y, L, W))) break;
            }
            boolean placed = kind.equals(StatsEngine.classifyShot(c, x, y, L, W));
            out.add(event(g, p, kind, i < ma[0], placed ? x : null, placed ? y : null, 1 + r.nextInt(4), coach, t));
        }
    }

    private void counter(List<GameEvent> out, Game g, UUID p, String type, int n, UUID coach, Instant t, Random r) {
        for (int i = 0; i < n; i++) out.add(event(g, p, type, null, null, null, 1 + r.nextInt(4), coach, t));
    }

    private GameEvent event(Game g, UUID p, String type, Boolean made, Double x, Double y, int period, UUID coach, Instant t) {
        return new GameEvent(g.getId(), new GameEvent.Content(p, type, made, period, null, x, y), coach, t);
    }
}
