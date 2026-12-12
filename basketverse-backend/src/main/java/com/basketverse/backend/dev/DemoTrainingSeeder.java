package com.basketverse.backend.dev;

import com.basketverse.backend.player.Player;
import com.basketverse.backend.player.PlayerRepository;
import com.basketverse.backend.tactic.TacticSystemRepository;
import com.basketverse.backend.team.Team;
import com.basketverse.backend.team.TeamRepository;
import com.basketverse.backend.training.Exercise;
import com.basketverse.backend.training.ExerciseRepository;
import com.basketverse.backend.training.SessionBlock;
import com.basketverse.backend.training.TrainingProgram;
import com.basketverse.backend.training.TrainingProgramRepository;
import com.basketverse.backend.training.TrainingService;
import com.basketverse.backend.training.TrainingSession;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.temporal.TemporalAdjusters;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * Entraînements de démonstration : bibliothèque d'exercices, programme de la semaine, séances du mardi et du jeudi
 * suivants, exercices assignés au joueur de démonstration (n° 30). Ajoutés aussi aux bases déjà créées.
 */
@Component
@Order(4)
@ConditionalOnProperty(name = "basketverse.demo-data.enabled", havingValue = "true")
public class DemoTrainingSeeder implements ApplicationRunner {

    private final TeamRepository teams;
    private final ExerciseRepository exercises;
    private final TrainingProgramRepository programs;
    private final TacticSystemRepository tactics;
    private final PlayerRepository players;
    private final TrainingService service;

    public DemoTrainingSeeder(TeamRepository teams, ExerciseRepository exercises, TrainingProgramRepository programs,
                              TacticSystemRepository tactics, PlayerRepository players, TrainingService service) {
        this.teams = teams;
        this.exercises = exercises;
        this.programs = programs;
        this.tactics = tactics;
        this.players = players;
        this.service = service;
    }

    private static Exercise.Content ex(String name, String objective, int min, Integer pMin, Integer pMax, int diff, String description,
                                       String instructions, String criteria, UUID tactic, Set<String> skills, Set<String> equipment) {
        return new Exercise.Content(name, description, objective, min, pMin, pMax, diff, instructions, criteria, tactic, null, skills, equipment);
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        Team team = teams.findAll().stream().filter(t -> !t.isDeleted() && DemoDataSeeder.TEAM_NAME.equals(t.getName())).findFirst().orElse(null);
        if (team == null || !exercises.findForTeam(team.getId()).isEmpty()) return;
        UUID horns = tactics.findForTeam(team.getId()).stream().findFirst().map(t -> t.getId()).orElse(null);

        Exercise warmup = service.createExercise(team, ex("Échauffement dynamique avec ballon", "Monter progressivement en intensité", 15, 4, 16, 1,
                "Course, déplacements défensifs et dribbles en ligne sur toute la longueur du terrain.",
                "Deux allers-retours par atelier ; consignes de posture à chaque ligne.", "Tous les joueurs terminent sans arrêt",
                null, Set.of("dribble", "coordination"), Set.of("ball", "cone")), null);
        Exercise shooting = service.createExercise(team, ex("Tirs en sortie d'écran", "Enchaîner réception et tir après un écran", 20, 3, 6, 3,
                "Le tireur sort d'un écran sur l'aile, reçoit et tire à mi-distance ou à 3 points.",
                "Pieds prêts avant la réception ; 10 tirs par joueur et par côté.", "Au moins 50 % de réussite à mi-distance",
                null, Set.of("mid_range", "three_point", "off_ball"), Set.of("ball")), null);
        Exercise zone = service.createExercise(team, ex("Défense de zone 2-3 : glissements", "Coordonner les glissements de la zone", 20, 8, 10, 3,
                "Cinq défenseurs en zone 2-3 face à des attaquants qui font circuler le ballon.",
                "Chaque passe déclenche le glissement ; le pivot annonce les entrées dans la raquette.",
                "Aucun tir ouvert concédé en 3 possessions consécutives", null, Set.of("team_defense", "positioning", "communication"),
                Set.of("ball", "bibs")), null);
        Exercise pnr = service.createExercise(team, ex("Horns — lecture du pick and roll", "Lire l'aide défensive après l'écran", 25, 5, 10, 4,
                "Mise en place Horns puis pick and roll axial ; le meneur choisit entre le roll et le pop.",
                "Jouer la séquence à vitesse réduite, puis à vitesse match.", "Bonne lecture dans 4 situations sur 5",
                horns, Set.of("game_reading", "passing"), Set.of("ball", "bibs")), null);
        Exercise ft = service.createExercise(team, ex("Lancers francs sous fatigue", "Garder la routine en état de fatigue", 10, 1, 12, 2,
                "Sprint aller-retour puis deux lancers francs.", "Respecter sa routine de tir à chaque passage.",
                "8 réussis sur 10", null, Set.of("free_throw", "focus"), Set.of("ball")), null);
        Exercise cool = service.createExercise(team, ex("Retour au calme et étirements", "Récupérer et prévenir les blessures", 10, 1, 20, 1,
                "Marche, respiration et étirements des membres inférieurs.", "Tenir chaque étirement 30 secondes.",
                "Fréquence cardiaque redescendue", null, Set.of(), Set.of()), null);

        LocalDate today = service.today();
        // Séances du mardi et du jeudi de la même semaine, à venir ; programme de cette semaine-là
        LocalDate tuesday = today.with(TemporalAdjusters.next(DayOfWeek.TUESDAY));
        LocalDate thursday = tuesday.plusDays(2);
        LocalDate monday = TrainingService.monday(tuesday);
        TrainingProgram week = new TrainingProgram(team, "Semaine défense de zone", monday,
                "Installer la zone 2-3 et la transition ; travail du tir en sortie d'écran.", service.now());
        programs.save(week);

        service.saveSession(new TrainingSession(team, null, service.now()),
                new TrainingSession.Header(tuesday, LocalTime.of(18, 30), "Défense de zone 2-3 et transition", "Salle d'entraînement des Warriors",
                        "Insister sur la communication défensive.", week.getId()),
                List.of(new SessionBlock.Content("warmup", warmup.getId(), null, 15, null),
                        new SessionBlock.Content("individual_technique", shooting.getId(), null, 20, null),
                        new SessionBlock.Content("defensive_drills", zone.getId(), null, 25, "Rotation des groupes toutes les 5 minutes"),
                        new SessionBlock.Content("game_situations", null, "Match 5 contre 5 avec zone imposée", 20, null),
                        new SessionBlock.Content("cooldown", cool.getId(), null, 10, null)),
                null, true);
        service.saveSession(new TrainingSession(team, null, service.now()),
                new TrainingSession.Header(thursday, LocalTime.of(18, 30), "Attaque placée : Horns", "Salle d'entraînement des Warriors", null,
                        week.getId()),
                List.of(new SessionBlock.Content("warmup", warmup.getId(), null, 15, null),
                        new SessionBlock.Content("team_tactics", pnr.getId(), null, 30, null),
                        new SessionBlock.Content("individual_technique", ft.getId(), null, 10, null),
                        new SessionBlock.Content("cooldown", cool.getId(), null, 10, null)),
                null, true);

        Player seven = players.findAll().stream()
                .filter(p -> !p.isDeleted() && p.getTeam().getId().equals(team.getId()) && Integer.valueOf(DemoDataSeeder.LINKED_NUMBER).equals(p.getJerseyNumber()))
                .findFirst().orElse(null);
        if (seven != null) {
            service.assign(shooting, List.of(seven.getId()), today.plusDays(3), "50 tentatives, noter le nombre de réussites.", null);
            service.assign(ft, List.of(seven.getId()), today.plusDays(5), null, null);
        }
    }
}
