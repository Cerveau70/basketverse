package com.basketverse.backend.stats;

import com.basketverse.backend.stats.StatsEngine.Event;
import com.basketverse.backend.stats.StatsEngine.Line;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class StatsEngineTest {

    static StatsCatalog basket() throws Exception {
        return StatsCatalogs.parse(new ObjectMapper().readTree(Files.readString(Path.of("/tmp/bk/main/sport-statistics/basketball.json"))));
    }

    static List<Event> events(UUID p, String type, Boolean made, int n) {
        List<Event> out = new ArrayList<>();
        for (int i = 0; i < n; i++) out.add(new Event(p, type, made));
        return out;
    }

    @Test
    void pointsPourcentagesEtTotauxCalcules() throws Exception {
        StatsCatalog c = basket();
        UUID a = UUID.randomUUID(), b = UUID.randomUUID();
        List<Event> ea = new ArrayList<>();
        ea.addAll(events(a, "fg2", true, 4));
        ea.addAll(events(a, "fg2", false, 4));
        ea.addAll(events(a, "fg3", true, 2));
        ea.addAll(events(a, "fg3", false, 3));
        ea.addAll(events(a, "ft", true, 3));
        ea.addAll(events(a, "ft", false, 1));
        ea.addAll(events(a, "oreb", null, 2));
        ea.addAll(events(a, "dreb", null, 5));
        Line la = StatsEngine.line(c, a, 28, ea);
        assertThat(la.get("pts")).isEqualTo(4 * 2 + 2 * 3 + 3);
        assertThat(la.get("fg_made")).isEqualTo(6);
        assertThat(la.get("fg_att")).isEqualTo(13);
        assertThat(la.pct().get("fg_pct")).isEqualTo(46.2);
        assertThat(la.pct().get("fg3_pct")).isEqualTo(40.0);
        assertThat(la.pct().get("ft_pct")).isEqualTo(75.0);
        assertThat(la.get("reb")).isEqualTo(7);

        Line lb = StatsEngine.line(c, b, 12, events(b, "fg3", false, 2));
        assertThat(lb.pct().get("ft_pct")).isNull();
        Line team = StatsEngine.sum(c, null, null, List.of(la, lb, StatsEngine.line(c, null, null, events(null, "tov", null, 3))));
        assertThat(team.get("pts")).isEqualTo(17);
        // Le pourcentage d'équipe vient des cumuls (2/7), pas de la moyenne des pourcentages des joueurs
        assertThat(team.pct().get("fg3_pct")).isEqualTo(28.6);
        assertThat(team.get("tov")).isEqualTo(3);
    }

    @Test
    void tirsPlacesClassesSelonLaLigneATroisPoints() throws Exception {
        StatsCatalog c = basket();
        double L = 28, W = 15;
        // Sous le panier droit, à 1,5 m du centre de l'arceau
        assertThat(StatsEngine.classifyShot(c, (L - 1.575 - 1.5) / L, 0.5, L, W)).isEqualTo("fg2");
        // Dans l'axe, à 7,5 m
        assertThat(StatsEngine.classifyShot(c, (L - 1.575 - 7.5) / L, 0.5, L, W)).isEqualTo("fg3");
        // Corner gauche du panier de gauche, à 6,8 m de l'axe et 0,5 m de la ligne de fond
        assertThat(StatsEngine.classifyShot(c, 0.5 / L, (W / 2 - 6.8) / W, L, W)).isEqualTo("fg3");
        // Juste à l'intérieur du corner
        assertThat(StatsEngine.classifyShot(c, 0.5 / L, (W / 2 - 6.3) / W, L, W)).isEqualTo("fg2");
    }

    @Test
    void forcesFaiblessesEtObjectifs() throws Exception {
        StatsCatalog c = basket();
        UUID a = UUID.randomUUID();
        List<Event> ev = new ArrayList<>();
        ev.addAll(events(a, "fg2", true, 30));
        ev.addAll(events(a, "fg2", false, 30));
        ev.addAll(events(a, "tov", null, 40));
        ev.addAll(events(a, "ast", null, 40));
        Line season = StatsEngine.line(c, null, null, ev); // 2 matchs
        var assessment = StatsEngine.assess(c, season, 2);
        assertThat(assessment).filteredOn(x -> x.metric().equals("tov")).first().extracting(StatsEngine.Assessment::level).isEqualTo("WEAKNESS");
        assertThat(assessment).filteredOn(x -> x.metric().equals("ast")).first().extracting(StatsEngine.Assessment::level).isEqualTo("STRENGTH");
        assertThat(assessment).filteredOn(x -> x.metric().equals("fg_pct")).first().extracting(StatsEngine.Assessment::level).isEqualTo("STRENGTH");

        var o = new StatsEngine.Objective("Moins de 12 pertes", "tov", StatsEngine.Comparator.LTE, 12);
        assertThat(StatsEngine.evaluate(o, StatsEngine.line(c, null, null, events(null, "tov", null, 10)), true).met()).isTrue();
        assertThat(StatsEngine.evaluate(o, StatsEngine.line(c, null, null, events(null, "tov", null, 14)), true).met()).isFalse();
        assertThat(StatsEngine.evaluate(o, season, false).met()).isNull();
    }
}
