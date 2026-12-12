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
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** Matchs et rotations (F-ROT-01 à 05) ; recette R-04 : proposition respectant les contraintes, puis modification à la main. */
@SpringBootTest
@ActiveProfiles("test")
@Transactional
class RotationApiTest extends ApiTestSupport {

    @Autowired
    ObjectMapper json;

    String teamId;
    String coach;
    Map<Integer, String> byNumber = new LinkedHashMap<>();

    @BeforeEach
    void team() throws Exception {
        coach = token("coach");
        teamId = JsonPath.read(call("GET", "/api/v1/teams", coach, null, 200), "$[0].id");
        String roster = call("GET", "/api/v1/teams/" + teamId + "/players", coach, null, 200);
        List<Map<String, Object>> list = JsonPath.read(roster, "$");
        for (Map<String, Object> p : list) byNumber.put((Integer) p.get("jerseyNumber"), (String) p.get("id"));
    }

    private String call(String method, String url, String token, Object body, int expected) throws Exception {
        var req = switch (method) {
            case "POST" -> post(url);
            case "PUT" -> put(url);
            case "DELETE" -> delete(url);
            default -> get(url);
        };
        String content = body == null ? "" : body instanceof String s ? s : json.writeValueAsString(body);
        var r = mvc.perform(req.header("Authorization", bearer(token)).contentType(MediaType.APPLICATION_JSON).content(content))
                .andReturn().getResponse();
        if (r.getStatus() != expected) throw new AssertionError(method + " " + url + " : " + r.getStatus() + " " + r.getContentAsString());
        return r.getContentAsString();
    }

    private List<String> ids(int... numbers) {
        List<String> out = new ArrayList<>();
        for (int n : numbers) out.add(byNumber.get(n));
        return out;
    }

    private String newGame() throws Exception {
        Map<String, Object> g = Map.of("opponentName", "Requins de San Pedro", "date", LocalDate.now().plusDays(10).toString(), "home", true,
                "competition", "Coupe U18");
        return JsonPath.read(call("POST", "/api/v1/teams/" + teamId + "/games", coach, g, 201), "$.id");
    }

    @Test
    void matchsEtDroits() throws Exception {
        String games = call("GET", "/api/v1/teams/" + teamId + "/games?scope=upcoming", coach, null, 200);
        long expected = com.basketverse.backend.dev.DemoTeamData.load().games().stream()
                .filter(g -> !g.completed() && !LocalDate.parse(g.dateUtc()).isBefore(LocalDate.now())).count();
        assertEquals(expected, ((List<?>) JsonPath.read(games, "$")).size());
        assertTrue(JsonPath.<Boolean>read(games, "$[0].hasRotation"));
        String id = newGame();
        // L'adversaire est réutilisé (nom sans tenir compte de la casse)
        call("POST", "/api/v1/teams/" + teamId + "/games", coach, Map.of("opponentName", "requins de san pedro", "date", LocalDate.now().plusDays(30).toString(), "home", false), 201);
        assertEquals(1, ((List<?>) JsonPath.read(call("GET", "/api/v1/teams/" + teamId + "/opponents", coach, null, 200), "$[?(@.name =~ /(?i)requins.*/)]")).size());
        // Joueur : voit les matchs, pas les rotations ; l'adjoint lit les rotations sans les modifier
        String joueur = token("joueur");
        call("GET", "/api/v1/teams/" + teamId + "/games", joueur, null, 200);
        call("GET", "/api/v1/games/" + id + "/rotation", joueur, null, 403);
        call("POST", "/api/v1/teams/" + teamId + "/games", joueur, Map.of("opponentName", "X", "date", "2027-01-01", "home", true), 403);
        String adjoint = token("adjoint");
        assertFalse(JsonPath.<Boolean>read(call("GET", "/api/v1/games/" + id + "/rotation", adjoint, null, 200), "$.canEdit"));
        call("POST", "/api/v1/games/" + id + "/rotation/proposal", adjoint, Map.of("settings", Map.of()), 403);
        // Dashboard : prochain match réel
        String dash = call("GET", "/api/v1/teams/" + teamId + "/dashboard", coach, null, 200);
        String today = LocalDate.now().toString();
        String next = com.basketverse.backend.dev.DemoTeamData.load().games().stream()
                .filter(x -> !x.completed() && x.dateUtc().compareTo(today) >= 0).findFirst().orElseThrow().opponent();
        assertEquals(next, JsonPath.read(dash, "$.nextGame.opponent"));
    }

    @Test
    void r04PropositionPuisModificationManuelle() throws Exception {
        String id = newGame();
        String view = call("GET", "/api/v1/games/" + id + "/rotation", coach, null, 200);
        assertEquals(40, (int) JsonPath.read(view, "$.format.slots"));
        assertEquals(5, (int) JsonPath.read(view, "$.format.lineupSize"));
        assertFalse(JsonPath.<Boolean>read(view, "$.saved"));
        // Le n° 7 est blessé : indisponible avec son motif (F-EFF-04)
        assertEquals(List.of(false), JsonPath.read(view, "$.players[?(@.jerseyNumber == 7)].available"));

        Map<String, Object> targets = new LinkedHashMap<>();
        targets.put(byNumber.get(30), 32);
        targets.put(byNumber.get(18), 6);
        Map<String, Object> settings = new LinkedHashMap<>();
        settings.put("starters", ids(30, 2, 15, 12, 20));
        settings.put("targetMinutes", targets);
        settings.put("tolerance", 2);
        settings.put("combinations", List.of(Map.of("type", "TOGETHER", "players", ids(0, 32)), Map.of("type", "APART", "players", ids(30, 3))));
        settings.put("positionRules", List.of(Map.of("position", "c", "min", 1)));
        settings.put("maxStint", 9);
        String proposal = call("POST", "/api/v1/games/" + id + "/rotation/proposal", coach, Map.of("settings", settings), 200);
        List<List<String>> planned = JsonPath.read(proposal, "$.planned");
        assertEquals(40, planned.size());
        for (List<String> l : planned) {
            assertEquals(5, l.size());
            assertFalse(l.contains(byNumber.get(7)));
            assertEquals(l.contains(byNumber.get(0)), l.contains(byNumber.get(32)));
            assertFalse(l.contains(byNumber.get(30)) && l.contains(byNumber.get(3)));
        }
        assertEquals(List.of(), JsonPath.read(proposal, "$.analysis.violations"));
        int minutes4 = ((List<Integer>) JsonPath.read(proposal, "$.analysis.players[?(@.playerId == '" + byNumber.get(30) + "')].plannedMinutes")).getFirst();
        assertTrue(Math.abs(minutes4 - 32) <= 2, "temps de jeu du n° 30 : " + minutes4);

        // Enregistrement, puis modification à la main : le n° 18 remplace un joueur à la minute 20
        Map<String, Object> body = new LinkedHashMap<>(Map.of("settings", settings, "planned", planned));
        String saved = call("PUT", "/api/v1/games/" + id + "/rotation", coach, body, 200);
        int version = JsonPath.read(saved, "$.version");
        List<List<String>> edited = new ArrayList<>();
        planned.forEach(l -> edited.add(new ArrayList<>(l)));
        List<String> minute20 = edited.get(19);
        String out = minute20.stream().filter(p -> !p.equals(byNumber.get(20)) && !p.equals(byNumber.get(0)) && !p.equals(byNumber.get(32))).findFirst().orElseThrow();
        String in = byNumber.values().stream().filter(p -> !minute20.contains(p) && !p.equals(byNumber.get(7)) && !p.equals(byNumber.get(0))
                && !p.equals(byNumber.get(32)) && !p.equals(byNumber.get(3))).findFirst().orElseThrow();
        minute20.set(minute20.indexOf(out), in);
        body.put("planned", edited);
        body.put("version", version);
        String after = call("PUT", "/api/v1/games/" + id + "/rotation", coach, body, 200);
        assertNotEquals(version, (int) JsonPath.read(after, "$.version"));
        List<Map<String, Object>> changes = JsonPath.read(after, "$.analysis.planned[?(@.slot == 19)]");
        assertFalse(changes.isEmpty());
        // Conflit de version
        call("PUT", "/api/v1/games/" + id + "/rotation", coach, body, 409);

        // Changements effectués : les 10 premières minutes jouées comme prévu
        List<List<String>> actual = new ArrayList<>();
        for (int s = 0; s < 40; s++) actual.add(s < 10 ? edited.get(s) : null);
        body.put("actual", actual);
        body.put("version", JsonPath.read(after, "$.version"));
        String played = call("PUT", "/api/v1/games/" + id + "/rotation", coach, body, 200);
        assertEquals(10, (int) JsonPath.read(played, "$.analysis.playedSlots"));
        List<Boolean> done = JsonPath.read(played, "$.analysis.planned[?(@.slot < 10)].done");
        assertTrue(done.stream().allMatch(Boolean.TRUE::equals));
        assertNull(((List<Object>) JsonPath.read(played, "$.analysis.planned[?(@.slot > 10)].done")).getFirst());

        // Un joueur indisponible ne peut pas figurer dans la rotation (règle serveur)
        edited.get(30).set(0, byNumber.get(7));
        body.put("planned", edited);
        body.put("version", JsonPath.read(played, "$.version"));
        String err = call("PUT", "/api/v1/games/" + id + "/rotation", coach, body, 422);
        assertTrue(err.contains("UNAVAILABLE_PLAYER"));
    }

    @Test
    void contraintesImpossiblesSignalees() throws Exception {
        String id = newGame();
        Map<String, Object> settings = Map.of(
                "combinations", List.of(Map.of("type", "TOGETHER", "players", ids(30, 0)), Map.of("type", "APART", "players", ids(30, 0))),
                "starters", ids(30, 2, 15, 12, 7));
        String p = call("POST", "/api/v1/games/" + id + "/rotation/proposal", coach, Map.of("settings", settings), 200);
        assertNull(JsonPath.read(p, "$.planned"));
        List<String> codes = JsonPath.read(p, "$.conflicts[*].code");
        assertTrue(codes.containsAll(List.of("CONTRADICTORY_COMBINATIONS", "STARTER_UNAVAILABLE")), codes.toString());
        // Saisie invalide refusée par le serveur
        call("POST", "/api/v1/games/" + id + "/rotation/proposal", coach, Map.of("settings", Map.of("starters", ids(30, 2))), 422);
        call("POST", "/api/v1/games/" + id + "/rotation/proposal", coach, Map.of("settings", Map.of("positionRules", List.of(Map.of("position", "gardien", "min", 1)))), 422);
    }
}
