package com.basketverse.backend.dev;

import com.basketverse.backend.tactic.TacticScene;
import com.basketverse.backend.tactic.TacticScene.Drawing;
import com.basketverse.backend.tactic.TacticScene.DrawingType;
import com.basketverse.backend.tactic.TacticScene.Element;
import com.basketverse.backend.tactic.TacticScene.ElementType;
import com.basketverse.backend.tactic.TacticService;
import com.basketverse.backend.tactic.TacticSystem;
import com.basketverse.backend.tactic.TacticSystemRepository;
import com.basketverse.backend.team.Team;
import com.basketverse.backend.team.TeamRepository;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Système de démonstration du tableau tactique (Horns, 4 étapes) pour l'équipe de démonstration.
 * Séparé de {@link DemoDataSeeder} pour s'ajouter aussi aux bases de démonstration déjà créées.
 */
@Component
@Order(3)
@ConditionalOnProperty(name = "basketverse.demo-data.enabled", havingValue = "true")
public class DemoTacticSeeder implements ApplicationRunner {

    private final TeamRepository teams;
    private final TacticSystemRepository systems;
    private final TacticService service;

    public DemoTacticSeeder(TeamRepository teams, TacticSystemRepository systems, TacticService service) {
        this.teams = teams;
        this.systems = systems;
        this.service = service;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        Team team = teams.findAll().stream().filter(t -> !t.isDeleted() && DemoDataSeeder.TEAM_NAME.equals(t.getName()))
                .findFirst().orElse(null);
        if (team == null || !systems.findForTeam(team.getId()).isEmpty()) return;
        service.create(team, new TacticSystem.Sheet("Horns — pick and roll", TacticSystem.Category.OFFENSE, "Systèmes",
                TacticSystem.CourtMode.HALF,
                "Créer un pick and roll axial avec deux options : le roll du pivot ou le pop de l'ailier fort.",
                "Attaque placée, fin de possession.",
                "Espacement maximal ; deux lectures simples pour le meneur.",
                "Prévisible si utilisé trop souvent ; demande un meneur capable de lire l'aide.",
                "Angle de l'écran ; timing du roll ; ne pas quitter le corner trop tôt."), horns(), null);
    }

    // Coordonnées en mètres depuis la ligne de fond du panier de droite (dx) et depuis la ligne de touche (y).
    private static double x(double dx) { return round((28 - dx) / 28); }
    private static double y(double ym) { return round(ym / 15); }
    private static double round(double v) { return Math.round(v * 10000) / 10000.0; }

    private static Element player(String id, String label, double dx, double ym) {
        return new Element(id, ElementType.PLAYER, x(dx), y(ym), label, null, null, null, null);
    }

    private static Element opponent(String id, String label, double dx, double ym) {
        return new Element(id, ElementType.OPPONENT, x(dx), y(ym), label, null, null, null, null);
    }

    private static Drawing line(String id, DrawingType type, String elementId, double... meters) {
        List<Double> pts = new ArrayList<>();
        for (int i = 0; i < meters.length; i += 2) {
            pts.add(x(meters[i]));
            pts.add(y(meters[i + 1]));
        }
        return new Drawing(id, type, pts, elementId, null, null);
    }

    private static TacticScene.Step step(String label, String note, int ms, Map<String, double[]> pos, String holder, List<Drawing> drawings) {
        List<Element> els = new ArrayList<>();
        for (String n : List.of("1", "2", "3", "4", "5")) {
            double[] p = pos.get(n);
            els.add(player("p" + n, n, p[0], p[1]));
        }
        els.add(opponent("d1", "X1", 8.0, 7.5));
        els.add(opponent("d2", "X2", 1.8, 2.2));
        els.add(opponent("d3", "X3", 1.8, 12.8));
        els.add(opponent("d4", "X4", 4.6, 5.6));
        els.add(opponent("d5", "X5", 4.6, 9.4));
        double[] h = pos.get(holder);
        els.add(new Element("ball", ElementType.BALL, x(h[0] - 0.35), y(h[1] + 0.35), null, null, null, null, "p" + holder));
        return new TacticScene.Step(label, note, ms, els, drawings);
    }

    private static List<TacticScene.Step> horns() {
        Map<String, double[]> s1 = Map.of("1", new double[]{9.5, 7.5}, "2", new double[]{0.9, 1.0}, "3", new double[]{0.9, 14.0},
                "4", new double[]{5.8, 5.05}, "5", new double[]{5.8, 9.95});
        Map<String, double[]> s2 = Map.of("1", new double[]{9.5, 7.5}, "2", new double[]{0.9, 1.0}, "3", new double[]{0.9, 14.0},
                "4", new double[]{5.8, 5.05}, "5", new double[]{8.7, 8.7});
        Map<String, double[]> s3 = Map.of("1", new double[]{5.6, 11.2}, "2", new double[]{0.9, 1.0}, "3", new double[]{0.9, 14.0},
                "4", new double[]{7.6, 3.4}, "5", new double[]{2.2, 8.2});
        Map<String, double[]> s4 = s3;
        return List.of(
                step("Mise en place", "Deux grands aux coudes, deux shooteurs dans les corners.", 1800, s1, "1",
                        List.of(line("sc5", DrawingType.SCREEN, "p5", 5.8, 9.95, 8.7, 8.7))),
                step("Pick and roll", "Le 1 attaque l'écran ; le 5 plonge, le 4 s'écarte.", 2400, s2, "1",
                        List.of(line("dr1", DrawingType.DRIBBLE, "p1", 9.5, 7.5, 7.6, 9.9, 5.6, 11.2),
                                line("roll5", DrawingType.RUN, "p5", 8.7, 8.7, 5.0, 8.9, 2.2, 8.2),
                                line("pop4", DrawingType.MOVE, "p4", 5.8, 5.05, 7.6, 3.4))),
                step("Passe au roll", "Si X5 reste sur le meneur, passe au 5 qui plonge.", 1400, s3, "1",
                        List.of(line("pass15", DrawingType.PASS, "ball", 5.25, 11.55, 1.85, 8.55))),
                step("Finition", "Le 5 conclut près du cercle ; le 4 reste en option de tir.", 1500, s4, "5", List.of()));
    }
}
