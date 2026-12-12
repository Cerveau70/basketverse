package com.basketverse.backend.api;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** Suivi des joueurs (F-SUI-01 à 05) et recette R-05 (un joueur ne voit que ses évaluations). */
@SpringBootTest
@ActiveProfiles("test")
@Transactional
class EvaluationApiTest extends ApiTestSupport {

    String teamId;
    String coach;
    String me;      // fiche du joueur de démonstration (n° 7)
    String other;   // un autre joueur

    @BeforeEach
    void team() throws Exception {
        coach = token("coach");
        teamId = JsonPath.read(call("GET", "/api/v1/teams", coach, null, 200), "$[0].id");
        String roster = call("GET", "/api/v1/teams/" + teamId + "/players", coach, null, 200);
        me = ((List<String>) JsonPath.read(roster, "$[?(@.jerseyNumber == 30)].id")).getFirst();
        other = ((List<String>) JsonPath.read(roster, "$[?(@.jerseyNumber != 30)].id")).getFirst();
    }

    private String call(String method, String url, String token, String body, int expected) throws Exception {
        var req = switch (method) {
            case "POST" -> post(url);
            case "PUT" -> put(url);
            case "DELETE" -> delete(url);
            default -> get(url);
        };
        var r = mvc.perform(req.header("Authorization", bearer(token)).contentType(MediaType.APPLICATION_JSON).content(body == null ? "" : body))
                .andReturn().getResponse();
        if (r.getStatus() != expected) throw new AssertionError(method + " " + url + " : " + r.getStatus() + " " + r.getContentAsString());
        return r.getContentAsString();
    }

    private static String today(int days) {
        return LocalDate.now().plusDays(days).toString();
    }

    @Test
    void rapportDeProgressionEtR05() throws Exception {
        String report = call("GET", "/api/v1/players/" + me + "/progress", coach, null, 200);
        assertEquals(3, (int) JsonPath.read(report, "$.evaluationCount"));
        assertEquals(4, ((List<?>) JsonPath.read(report, "$.categories")).size());
        assertEquals(10, (int) JsonPath.read(report, "$.rating.max"));
        assertEquals(3, ((List<?>) JsonPath.read(report, "$.series")).size());
        assertNotNull(JsonPath.read(report, "$.overall"));
        // lacunes détectées et exercices recommandés qui les travaillent
        List<Map<String, Object>> weak = JsonPath.read(report, "$.weaknesses");
        assertFalse(weak.isEmpty());
        List<String> weakSkills = weak.stream().map(w -> (String) w.get("skill")).toList();
        List<List<String>> recSkills = JsonPath.read(report, "$.recommendations[*].skills");
        assertTrue(recSkills.stream().allMatch(l -> l.stream().allMatch(weakSkills::contains)));
        assertEquals(3, ((List<?>) JsonPath.read(report, "$.objectives")).size());
        assertTrue(JsonPath.<Boolean>read(report, "$.canEvaluate"));

        // R-05 : le joueur lit sa progression, pas celle des autres
        String joueur = token("joueur");
        String mine = call("GET", "/api/v1/players/" + me + "/progress", joueur, null, 200);
        assertFalse(JsonPath.<Boolean>read(mine, "$.canEvaluate"));
        call("GET", "/api/v1/players/" + other + "/progress", joueur, null, 403);
        call("GET", "/api/v1/players/" + other + "/evaluations", joueur, null, 403);
        call("GET", "/api/v1/teams/" + teamId + "/progress", joueur, null, 403);
        call("POST", "/api/v1/players/" + me + "/evaluations", joueur, "{\"date\":\"" + today(0) + "\",\"scores\":{\"dribble\":9}}", 403);

        // vue d'équipe et tableau de bord
        String overview = call("GET", "/api/v1/teams/" + teamId + "/progress", coach, null, 200);
        assertEquals(18, ((List<?>) JsonPath.read(overview, "$.players")).size());
        assertEquals(5, ((List<?>) JsonPath.read(overview, "$.latest")).size());
        assertEquals(8, ((List<?>) JsonPath.read(overview, "$.weekly")).size());
        String dash = call("GET", "/api/v1/teams/" + teamId + "/dashboard", coach, null, 200);
        assertEquals(List.of(), JsonPath.read(dash, "$.pendingModules"));
        assertEquals(5, ((List<?>) JsonPath.read(dash, "$.progress.latest")).size());
        String dashPlayer = call("GET", "/api/v1/teams/" + teamId + "/dashboard", joueur, null, 200);
        assertEquals(3, ((List<?>) JsonPath.read(dashPlayer, "$.progress.series")).size());
    }

    @Test
    void notationValideeParLeServeur() throws Exception {
        String url = "/api/v1/players/" + other + "/evaluations";
        String created = call("POST", url, coach, "{\"date\":\"" + today(0) + "\",\"notes\":\"Test\",\"scores\":{\"dribble\":9,\"speed\":4}}", 201);
        String id = JsonPath.read(created, "$.id");
        assertEquals(6.5, (double) JsonPath.read(created, "$.average"));
        call("POST", url, coach, "{\"date\":\"" + today(0) + "\",\"scores\":{\"inconnue\":5}}", 422);
        call("POST", url, coach, "{\"date\":\"" + today(0) + "\",\"scores\":{\"dribble\":11}}", 422);
        call("POST", url, coach, "{\"date\":\"" + today(3) + "\",\"scores\":{\"dribble\":5}}", 422);
        call("POST", url, coach, "{\"date\":\"" + today(0) + "\",\"scores\":{}}", 422);

        // préparateur physique : compétences physiques seulement
        String prepa = token("prepa");
        call("POST", url, prepa, "{\"date\":\"" + today(0) + "\",\"scores\":{\"speed\":7,\"endurance\":6}}", 201);
        call("POST", url, prepa, "{\"date\":\"" + today(0) + "\",\"scores\":{\"dribble\":7}}", 403);
        call("PUT", "/api/v1/evaluations/" + id, prepa, "{\"date\":\"" + today(0) + "\",\"scores\":{\"speed\":5},\"version\":0}", 403);

        // modification avec verrou optimiste
        call("PUT", "/api/v1/evaluations/" + id, coach, "{\"date\":\"" + today(-1) + "\",\"scores\":{\"dribble\":8},\"version\":0}", 200);
        call("PUT", "/api/v1/evaluations/" + id, coach, "{\"date\":\"" + today(-1) + "\",\"scores\":{\"dribble\":7},\"version\":0}", 409);
        String list = call("GET", url, coach, null, 200);
        assertEquals(5, ((List<?>) JsonPath.read(list, "$")).size());
        // la plus récente en premier
        assertEquals(today(0), JsonPath.read(list, "$[0].date"));
        call("DELETE", "/api/v1/evaluations/" + id, coach, null, 204);
        assertEquals(4, ((List<?>) JsonPath.read(call("GET", url, coach, null, 200), "$")).size());
    }

    @Test
    void objectifsAvecEcheanceEtSuivi() throws Exception {
        String url = "/api/v1/players/" + other + "/objectives";
        call("POST", url, coach, "{\"title\":\"Cible sans compétence\",\"targetValue\":8}", 422);
        call("POST", url, coach, "{\"title\":\"Cible hors échelle\",\"skillCode\":\"dribble\",\"targetValue\":12}", 422);
        String o = call("POST", url, coach, "{\"title\":\"Dribble à 10\",\"skillCode\":\"dribble\",\"targetValue\":10,\"dueDate\":\"" + today(-1) + "\"}", 201);
        assertTrue(JsonPath.<Boolean>read(o, "$.overdue"));
        assertNotNull(JsonPath.read(o, "$.currentValue"));
        assertEquals("Dribble", JsonPath.read(o, "$.skillLabel"));
        String id = JsonPath.read(o, "$.id");
        String done = call("PUT", "/api/v1/objectives/" + id, coach,
                "{\"title\":\"Dribble à 10\",\"skillCode\":\"dribble\",\"targetValue\":10,\"dueDate\":\"" + today(-1) + "\",\"status\":\"DONE\",\"version\":0}", 200);
        assertEquals("DONE", JsonPath.read(done, "$.status"));
        assertFalse(JsonPath.<Boolean>read(done, "$.overdue"));
        call("PUT", "/api/v1/objectives/" + id, token("joueur"), "{\"title\":\"x\",\"version\":1}", 403);
        // historique de la fiche joueur
        List<String> kinds = JsonPath.read(call("GET", "/api/v1/players/" + other + "/history", coach, null, 200), "$[*].kind");
        assertTrue(kinds.contains("OBJECTIVE"));
    }
}
