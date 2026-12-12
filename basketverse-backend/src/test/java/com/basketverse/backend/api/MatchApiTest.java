package com.basketverse.backend.api;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** Matchs et statistiques (F-MAT-01 à 05) ; recette R-06 : statistiques recalculées et reflétées au tableau de bord. */
@SpringBootTest
@ActiveProfiles("test")
@Transactional
class MatchApiTest extends ApiTestSupport {

    @Autowired
    ObjectMapper json;

    String teamId;
    String coach;
    Map<Integer, String> byNumber = new LinkedHashMap<>();

    @BeforeEach
    void team() throws Exception {
        coach = token("coach");
        teamId = JsonPath.read(call("GET", "/api/v1/teams", coach, null, 200), "$[0].id");
        List<Map<String, Object>> list = JsonPath.read(call("GET", "/api/v1/teams/" + teamId + "/players", coach, null, 200), "$");
        for (Map<String, Object> p : list) byNumber.put((Integer) p.get("jerseyNumber"), (String) p.get("id"));
    }

    private String call(String method, String url, String token, Object body, int expected) throws Exception {
        var req = switch (method) {
            case "POST" -> post(url);
            case "PUT" -> put(url);
            case "DELETE" -> delete(url);
            default -> get(url);
        };
        String content = body == null ? "" : json.writeValueAsString(body);
        var r = mvc.perform(req.header("Authorization", bearer(token)).contentType(MediaType.APPLICATION_JSON).content(content)).andReturn().getResponse();
        if (r.getStatus() != expected) throw new AssertionError(method + " " + url + " : " + r.getStatus() + " " + r.getContentAsString());
        return r.getContentAsString();
    }

    private String playedGame() throws Exception {
        return JsonPath.read(call("POST", "/api/v1/teams/" + teamId + "/games", coach,
                Map.of("opponentName", "Lions de Bouaké", "date", LocalDate.now().minusDays(1).toString(), "home", true), 201), "$.id");
    }

    private void event(String game, Integer number, String type, Boolean made) throws Exception {
        Map<String, Object> b = new LinkedHashMap<>();
        b.put("playerId", number == null ? null : byNumber.get(number));
        b.put("type", type);
        b.put("made", made);
        call("POST", "/api/v1/games/" + game + "/events", coach, b, 201);
    }

    @Test
    void r06StatistiquesRecalculeesEtTableauDeBord() throws Exception {
        String g = playedGame();
        for (int i = 0; i < 3; i++) event(g, 4, "fg2", true);
        event(g, 4, "fg2", false);
        event(g, 7, "fg3", true);
        event(g, 7, "fg3", false);
        event(g, 7, "fg3", false);
        event(g, 9, "ft", true);
        event(g, 9, "ft", false);
        event(g, 9, "dreb", null);
        event(g, 12, "oreb", null);
        event(g, null, "tov", null);
        String s = call("GET", "/api/v1/games/" + g + "/stats", coach, null, 200);
        assertEquals(10, (int) JsonPath.read(s, "$.team.values.pts"));
        assertEquals(57.1, (double) JsonPath.read(s, "$.team.pct.fg_pct"));
        assertEquals(33.3, (double) JsonPath.read(s, "$.team.pct.fg3_pct"));
        assertEquals(50.0, (double) JsonPath.read(s, "$.team.pct.ft_pct"));
        assertEquals(2, (int) JsonPath.read(s, "$.team.values.reb"));
        assertEquals(1, (int) JsonPath.read(s, "$.team.values.tov"));
        assertEquals(List.of(6), JsonPath.read(s, "$.players[?(@.player.jerseyNumber == 4)].line.values.pts"));
        assertEquals("NO_SCORE", JsonPath.read(s, "$.scoreCheck"));

        // Score officiel différent des points saisis : signalé
        String r = call("PUT", "/api/v1/games/" + g + "/result", coach, Map.of("ourScore", 12, "theirScore", 8), 200);
        assertEquals("MISMATCH", JsonPath.read(r, "$.scoreCheck"));
        assertEquals("WIN", JsonPath.read(r, "$.result.outcome"));
        event(g, 15, "fg2", true);
        assertEquals("MATCH", JsonPath.read(call("GET", "/api/v1/games/" + g + "/stats", coach, null, 200), "$.scoreCheck"));

        // Suppression d'une saisie : recalcul
        List<String> ids = JsonPath.read(call("GET", "/api/v1/games/" + g + "/stats", coach, null, 200), "$.events[?(@.type == 'ft' && @.made == true)].id");
        call("DELETE", "/api/v1/game-events/" + ids.getFirst(), coach, null, 204);
        assertEquals(11, (int) JsonPath.read(call("GET", "/api/v1/games/" + g + "/stats", coach, null, 200), "$.team.values.pts"));

        // Tableau de bord : plus aucune maquette, résultat et saison réels
        String dash = call("GET", "/api/v1/teams/" + teamId + "/dashboard", coach, null, 200);
        assertEquals(List.of(), JsonPath.read(dash, "$.pendingModules"));
        assertEquals("Lions de Bouaké", JsonPath.read(dash, "$.results[0].opponent"));
        assertEquals(12, (int) JsonPath.read(dash, "$.results[0].ourScore"));
        assertEquals(4, (int) JsonPath.read(dash, "$.season.wins") + (int) JsonPath.read(dash, "$.season.losses") + (int) JsonPath.read(dash, "$.season.draws"));
    }

    @Test
    void reglesServeur() throws Exception {
        String g = playedGame();
        // Tir placé : la valeur vient de la position (7,5 m dans l'axe du panier de droite → 3 points)
        Map<String, Object> shot = new LinkedHashMap<>(Map.of("playerId", byNumber.get(4), "type", "fg2", "made", true, "x", (28 - 1.575 - 7.5) / 28, "y", 0.5));
        assertEquals("fg3", JsonPath.read(call("POST", "/api/v1/games/" + g + "/events", coach, shot, 201), "$.type"));
        // Joueur blessé (n° 14), type inconnu, tir sans réussite, match à venir
        call("POST", "/api/v1/games/" + g + "/events", coach, Map.of("playerId", byNumber.get(14), "type", "dreb"), 422);
        call("POST", "/api/v1/games/" + g + "/events", coach, Map.of("playerId", byNumber.get(4), "type", "dunk"), 422);
        call("POST", "/api/v1/games/" + g + "/events", coach, Map.of("playerId", byNumber.get(4), "type", "fg2"), 422);
        String future = JsonPath.read(call("GET", "/api/v1/teams/" + teamId + "/games?scope=upcoming", coach, null, 200), "$[0].id");
        call("POST", "/api/v1/games/" + future + "/events", coach, Map.of("type", "dreb"), 422);
        call("PUT", "/api/v1/games/" + g + "/minutes", coach, Map.of("minutes", Map.of(byNumber.get(4), 45)), 422);
        // Objectif collectif évalué sur les statistiques
        Map<String, Object> plan = Map.of("offense", List.of(), "defense", List.of(), "objectives",
                List.of(Map.of("label", "Au moins 1 tir à 3 points réussi", "metric", "fg3_made", "comparator", "GTE", "target", 1)));
        call("PUT", "/api/v1/games/" + g + "/plan", coach, plan, 422); // fg3_made n'est pas une métrique d'objectif
        plan = Map.of("offense", List.of(), "defense", List.of(), "objectives",
                List.of(Map.of("label", "Au moins 50 % à 3 points", "metric", "fg3_pct", "comparator", "GTE", "target", 50)));
        String p = call("PUT", "/api/v1/games/" + g + "/plan", coach, plan, 200);
        assertTrue(JsonPath.<Boolean>read(p, "$.plan.objectives[0].met"));
        // Droits : adjoint saisit, joueur ne voit que sa ligne
        call("POST", "/api/v1/games/" + g + "/events", token("adjoint"), Map.of("playerId", byNumber.get(7), "type", "ast"), 201);
        String joueur = token("joueur");
        call("POST", "/api/v1/games/" + g + "/events", joueur, Map.of("type", "ast"), 403);
        String mine = call("GET", "/api/v1/games/" + g + "/stats", joueur, null, 200);
        assertTrue(JsonPath.<Boolean>read(mine, "$.ownOnly"));
        assertTrue(((List<?>) JsonPath.read(mine, "$.roster")).isEmpty());
        assertTrue(((List<?>) JsonPath.read(mine, "$.players")).size() <= 1);
    }

    @Test
    void saisonForcesEtFaiblesses() throws Exception {
        String s = call("GET", "/api/v1/teams/" + teamId + "/stats/season", coach, null, 200);
        assertEquals(3, (int) JsonPath.read(s, "$.gamesWithStats"));
        assertFalse(((List<?>) JsonPath.read(s, "$.assessment")).isEmpty());
        assertFalse(((List<?>) JsonPath.read(s, "$.shots")).isEmpty());
        // Le score officiel des matchs de démonstration égale les points calculés
        List<Integer> official = JsonPath.read(s, "$.games[?(@.ourScore)].ourScore");
        List<Integer> computed = JsonPath.read(s, "$.games[?(@.ourScore)].computedPoints");
        assertEquals(official, computed);
        String joueur = call("GET", "/api/v1/teams/" + teamId + "/stats/season", token("joueur"), null, 200);
        assertNull(JsonPath.read(joueur, "$.team"));
        assertTrue(((List<?>) JsonPath.read(joueur, "$.players")).size() <= 1);
    }
}
