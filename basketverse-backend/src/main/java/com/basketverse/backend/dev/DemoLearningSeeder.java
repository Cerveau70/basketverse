package com.basketverse.backend.dev;

import com.basketverse.backend.learning.Content;
import com.basketverse.backend.learning.ContentRepository;
import com.basketverse.backend.learning.LearningPath;
import com.basketverse.backend.learning.LearningPathRepository;
import com.basketverse.backend.learning.LearningService;
import com.basketverse.backend.learning.PathStep;
import com.basketverse.backend.tactic.TacticSystemRepository;
import com.basketverse.backend.team.Team;
import com.basketverse.backend.team.TeamRepository;
import com.basketverse.backend.training.ExerciseRepository;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

import java.util.ArrayList;
import java.util.List;

/** Parcours d'auto-entraînement de démonstration (F-GEN-03) : texte, schéma animé, exercice et quiz. */
@Component
@Order(5)
@ConditionalOnProperty(name = "basketverse.demo-data.enabled", havingValue = "true")
public class DemoLearningSeeder implements ApplicationRunner {

    private final TeamRepository teams;
    private final ContentRepository contents;
    private final LearningPathRepository paths;
    private final LearningService service;
    private final ExerciseRepository exercises;
    private final TacticSystemRepository tactics;
    private final ObjectMapper json;

    public DemoLearningSeeder(TeamRepository teams, ContentRepository contents, LearningPathRepository paths, LearningService service,
                              ExerciseRepository exercises, TacticSystemRepository tactics, ObjectMapper json) {
        this.teams = teams;
        this.contents = contents;
        this.paths = paths;
        this.service = service;
        this.exercises = exercises;
        this.tactics = tactics;
        this.json = json;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        Team team = teams.findAll().stream().filter(t -> !t.isDeleted() && DemoDataSeeder.TEAM_NAME.equals(t.getName())).findFirst().orElse(null);
        if (team == null || !contents.findForTeam(team.getId()).isEmpty()) return;

        Content text = service.createContent(team, Content.Kind.TEXT, "Lire une défense de zone 2-3", json.createObjectNode().put("markdown", """
                # Attaquer une zone 2-3

                La zone 2-3 protège la raquette : deux défenseurs en haut, trois en bas. Elle laisse des **espaces entre les lignes**.

                ## Les trois clés
                1. **Faire bouger le ballon** plus vite que les défenseurs : chaque passe oblige la zone à glisser.
                2. **Occuper le poste haut** (ligne des lancers francs) : le défenseur du milieu doit choisir.
                3. **Tirer depuis les coins** quand l'ailier bas sort trop tard.

                > Avant la vidéo : repérez qui défend sur le poste haut et à quel moment il hésite.
                """), null);

        List<PathStep.Content> steps = new ArrayList<>();
        steps.add(new PathStep.Content(null, text, null, null, 20));
        tactics.findForTeam(team.getId()).stream().filter(t -> !t.isDeleted()).findFirst().ifPresent(t -> {
            Content schema = service.createContent(team, Content.Kind.SCHEMA, "Schéma animé : " + t.getName(),
                    json.createObjectNode().put("tacticSystemId", t.getId().toString()), null);
            steps.add(new PathStep.Content(null, schema, null, "Observer le schéma animé", 15));
        });
        exercises.findForTeam(team.getId()).stream().filter(e -> !e.isDeleted() && e.content().name().startsWith("Tirs")).findFirst().ifPresent(e -> {
            Content ex = service.createContent(team, Content.Kind.EXERCISE, e.content().name(),
                    json.createObjectNode().put("exerciseId", e.getId().toString()), null);
            steps.add(new PathStep.Content(null, ex, null, "À faire à l'entraînement libre", 10));
        });

        ObjectNode quiz = json.createObjectNode();
        ArrayNode qs = quiz.putArray("questions");
        q(qs, "Où se trouvent les espaces d'une zone 2-3 ?", List.of("Entre les lignes de défenseurs", "Sous le panier", "Au milieu de terrain"), 0,
                "Deux lignes (2 en haut, 3 en bas) laissent un espace au poste haut et dans les coins.");
        q(qs, "Quel poste met la zone en difficulté ?", List.of("Le poste bas côté ballon", "Le poste haut", "Le coin opposé au ballon"), 1,
                "Au poste haut, le défenseur central doit choisir entre le ballon et la raquette.");
        q(qs, "Que provoque une passe rapide ?", List.of("Un glissement de toute la zone", "Une faute", "Un changement de défense"), 0,
                "Chaque passe oblige la zone à glisser : plus elle est rapide, plus les défenseurs arrivent tard.");
        Content q = service.createContent(team, Content.Kind.QUIZ, "Quiz — attaque de zone", quiz, null);
        steps.add(new PathStep.Content(null, q, null, null, 0));

        LearningPath p = new LearningPath(team, null, service.now());
        p.apply(new LearningPath.Header("Attaquer la zone 2-3", "Parcours d'auto-entraînement : comprendre, observer, s'exercer puis vérifier.",
                "Savoir où attaquer une défense de zone et pourquoi.", true), steps, service.now());
        paths.save(p);
    }

    private static void q(ArrayNode qs, String prompt, List<String> choices, int answer, String explanation) {
        ObjectNode o = qs.addObject();
        o.put("prompt", prompt);
        ArrayNode cs = o.putArray("choices");
        choices.forEach(cs::add);
        o.put("answer", answer);
        o.put("explanation", explanation);
    }
}
