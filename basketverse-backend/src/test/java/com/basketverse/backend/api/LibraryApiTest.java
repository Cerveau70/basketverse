package com.basketverse.backend.api;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** Bibliothèque des systèmes (F-SYS-01 à 05) : systèmes livrés, recherche, favoris, historique, personnalisation. */
@SpringBootTest
@ActiveProfiles("test")
@Transactional
class LibraryApiTest extends ApiTestSupport {

    String teamId;
    String coach;

    @BeforeEach
    void team() throws Exception {
        coach = token("coach");
        teamId = JsonPath.read(call("GET", "/api/v1/teams", coach, null, 200), "$[0].id");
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

    private String lib(String query) throws Exception {
        return call("GET", "/api/v1/teams/" + teamId + "/library" + query, coach, null, 200);
    }

    private String idOf(String name) throws Exception {
        List<String> ids = JsonPath.read(lib(""), "$[?(@.name == '" + name + "')].id");
        return ids.getFirst();
    }

    @Test
    void systemesLivresPreAnimesEtRecherche() throws Exception {
        String all = lib("");
        List<String> names = JsonPath.read(all, "$[*].name");
        assertEquals(40, names.size());
        assertEquals(20, ((List<?>) JsonPath.read(lib("?category=DEFENSE"), "$")).size());
        // toutes les familles du cahier des charges (F-SYS-02, F-SYS-03)
        for (String n : List.of("Zone 2-3", "Zone 1-3-1", "Box-and-One", "Triangle-and-Two", "Match-up zone", "Pressing tout terrain 2-2-1",
                "Motion offense", "Princeton", "Flex", "Spain Pick and Roll", "Dribble Handoff", "Contre-attaque (Fast Break)")) {
            assertTrue(names.contains(n), n);
        }
        // chaque système est animé (au moins trois étapes)
        List<Integer> steps = JsonPath.read(all, "$[*].stepCount");
        assertTrue(steps.stream().allMatch(s -> s >= 3));
        // recherche sans accents ni casse, sur le nom, la famille et l'objectif
        assertEquals(6, ((List<?>) JsonPath.read(lib("?q=ZONE&family=Zones"), "$")).size());
        List<String> found = JsonPath.read(lib("?q=ecran"), "$[*].name");
        assertTrue(found.contains("Spain Pick and Roll"), found.toString());
        // fiche complète (F-SYS-01) et lecture seule
        String id = JsonPath.read(lib("?q=horns"), "$[0].id");
        String view = call("GET", "/api/v1/tactics/" + id, coach, null, 200);
        assertTrue(JsonPath.<Boolean>read(view, "$.library"));
        assertTrue(!JsonPath.<Boolean>read(view, "$.editable"));
        assertTrue(((String) JsonPath.read(view, "$.vigilance")).length() > 10);
        call("GET", "/api/v1/teams/" + teamId + "/library?sort=autre", coach, null, 400);
    }

    @Test
    void favorisHistoriqueEtPersonnalisation() throws Exception {
        String zone = idOf("Zone 2-3");
        String pnr = idOf("Pick and Pop");
        call("PUT", "/api/v1/library/" + zone + "/favorite", coach, null, 204);
        call("PUT", "/api/v1/library/" + zone + "/favorite", coach, null, 204);
        assertEquals(List.of("Zone 2-3"), JsonPath.read(lib("?favoritesOnly=true"), "$[*].name"));
        // les favoris sont personnels
        String joueur = token("joueur");
        assertEquals(0, ((List<?>) JsonPath.read(call("GET", "/api/v1/teams/" + teamId + "/library?favoritesOnly=true", joueur, null, 200), "$")).size());

        call("POST", "/api/v1/library/" + pnr + "/views", coach, "{\"teamId\":\"" + teamId + "\"}", 204);
        // personnalisation : duplication dans l'équipe, modifiable, liée à l'original
        String copy = call("POST", "/api/v1/tactics/" + zone + "/duplicate", coach, "{\"teamId\":\"" + teamId + "\",\"name\":\"Notre 2-3\"}", 201);
        assertTrue(JsonPath.<Boolean>read(copy, "$.editable"));
        assertEquals(zone, JsonPath.read(copy, "$.sourceId"));
        // un joueur ne duplique pas, et personne ne modifie un système livré
        call("POST", "/api/v1/tactics/" + zone + "/duplicate", joueur, "{\"teamId\":\"" + teamId + "\"}", 403);

        String history = call("GET", "/api/v1/library/history", coach, null, 200);
        assertEquals(List.of("Zone 2-3", "Pick and Pop"), JsonPath.read(history, "$[*].name"));
        assertEquals("DUPLICATE", JsonPath.read(history, "$[0].action"));
        String recent = lib("?sort=recent");
        assertEquals("Zone 2-3", JsonPath.read(recent, "$[0].name"));
        assertEquals(1, (int) JsonPath.read(recent, "$[0].copies"));
        assertTrue(JsonPath.<Boolean>read(recent, "$[0].favorite"));

        call("DELETE", "/api/v1/library/" + zone + "/favorite", coach, null, 204);
        assertEquals(0, ((List<?>) JsonPath.read(lib("?favoritesOnly=true"), "$")).size());
        call("PUT", "/api/v1/library/" + JsonPath.read(copy, "$.id") + "/favorite", coach, null, 404);
    }
}
