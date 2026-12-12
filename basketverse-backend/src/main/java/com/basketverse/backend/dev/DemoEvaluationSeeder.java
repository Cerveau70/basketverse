package com.basketverse.backend.dev;

import com.basketverse.backend.evaluation.EvaluationRepository;
import com.basketverse.backend.evaluation.EvaluationService;
import com.basketverse.backend.evaluation.PlayerObjective;
import com.basketverse.backend.player.Player;
import com.basketverse.backend.player.PlayerRepository;
import com.basketverse.backend.sport.ProfileCodes;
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

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Évaluations de démonstration (F-SUI) : trois évaluations par joueur (il y a 8 semaines, 4 semaines et 3 jours),
 * avec des progressions et quelques régressions, et des objectifs pour le joueur de démonstration (n° 30).
 */
@Component
@Order(6)
@ConditionalOnProperty(name = "basketverse.demo-data.enabled", havingValue = "true")
public class DemoEvaluationSeeder implements ApplicationRunner {

    private final TeamRepository teams;
    private final PlayerRepository players;
    private final EvaluationRepository evaluations;
    private final EvaluationService service;
    private final ProfileCodes codes;
    private final AppUserRepository users;

    public DemoEvaluationSeeder(TeamRepository teams, PlayerRepository players, EvaluationRepository evaluations, EvaluationService service,
                                ProfileCodes codes, AppUserRepository users) {
        this.teams = teams;
        this.players = players;
        this.evaluations = evaluations;
        this.service = service;
        this.codes = codes;
        this.users = users;
    }

    /** Valeur pseudo-aléatoire déterministe dans [0, n). */
    private static int hash(String s, int n) {
        return Math.floorMod(s.hashCode() * 31 + 17, n);
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        Team team = teams.findAll().stream().filter(t -> !t.isDeleted() && DemoDataSeeder.TEAM_NAME.equals(t.getName())).findFirst().orElse(null);
        if (team == null || !evaluations.findForTeam(team.getId()).isEmpty()) return;
        UUID coach = users.findByEmail("coach@basketverse.local").map(AppUser::getId).orElse(null);
        List<String> skills = List.copyOf(codes.skills(team).keySet());
        ProfileCodes.Rating r = codes.rating(team);
        LocalDate today = service.today();
        for (Player p : players.findByTeamIdAndDeletedAtIsNullOrderByJerseyNumberAsc(team.getId())) {
            String who = p.getFirstName() + p.getLastName();
            for (int round = 0; round < 3; round++) {
                Map<String, Integer> scores = new LinkedHashMap<>();
                for (String s : skills) {
                    int base = 3 + hash(who + s, 5);                       // 3 à 7
                    int trend = hash(s + who + "t", 4) == 0 ? -1 : 1;     // un quart des compétences régresse
                    int v = base + trend * round;
                    scores.put(s, Math.max(r.min(), Math.min(r.max(), v)));
                }
                LocalDate date = today.minusDays(round == 0 ? 56 : round == 1 ? 28 : 3);
                service.create(p, date, round == 2 ? "Évaluation de mi-saison." : null, scores, coach);
            }
            if (p.getJerseyNumber() != null && p.getJerseyNumber() == DemoDataSeeder.LINKED_NUMBER) {
                service.createObjective(p, new PlayerObjective.Content("Atteindre 8 en tir à 3 points",
                        "50 tirs en sortie d'écran après chaque séance.", "three_point", 8, today.plusWeeks(6)), coach);
                service.createObjective(p, new PlayerObjective.Content("Être plus présent au rebond défensif",
                        "Box-out systématique ; 5 rebonds par match.", "defensive_rebound", 7, today.plusWeeks(4)), coach);
                service.createObjective(p, new PlayerObjective.Content("Communiquer en défense", "Annoncer chaque écran.", "communication", null,
                        today.minusDays(5)), coach);
            }
        }
    }
}
