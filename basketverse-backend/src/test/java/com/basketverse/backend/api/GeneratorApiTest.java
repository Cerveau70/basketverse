package com.basketverse.backend.api;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.io.ByteArrayInputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** R-08 : un sport fictif ajouté par simple profil, puis une application générée et exportée (F-GEN-04, F-GEN-05). */
@SpringBootTest
@ActiveProfiles("test")
@Transactional
class GeneratorApiTest extends ApiTestSupport {

    private String call(String method, String url, String token, String body, int expected) throws Exception {
        var req = "POST".equals(method) ? post(url) : get(url);
        return mvc.perform(req.header("Authorization", bearer(token)).contentType(MediaType.APPLICATION_JSON).content(body == null ? "" : body))
                .andExpect(status().is(expected)).andReturn().getResponse().getContentAsString();
    }

    @Test
    void sportFictifPuisApplicationGenereeEtPaquet() throws Exception {
        String admin = token("admin");
        String coach = token("coach");
        String profile = new String(getClass().getResourceAsStream("/sport-profile-examples/aerocrosse.json").readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);

        call("POST", "/api/v1/sports", coach, profile, 403);
        call("POST", "/api/v1/sports", admin, "{\"schemaVersion\":1,\"code\":\"X\",\"version\":1}", 422);
        call("POST", "/api/v1/sports", admin, profile, 201);
        call("POST", "/api/v1/sports", admin, profile, 409);
        List<String> codes = JsonPath.read(call("GET", "/api/v1/sports", admin, null, 200), "$[*].code");
        assertTrue(codes.contains("aerocrosse"));

        String source = JsonPath.read(call("GET", "/api/v1/teams", coach, null, 200), "$[0].id");
        String pathId = JsonPath.read(call("GET", "/api/v1/teams/" + source + "/paths", coach, null, 200), "$[0].id");
        String req = "{\"name\":\"Aérocrosse Académie\",\"sportCode\":\"aerocrosse\",\"teamName\":\"Escouade A\",\"category\":\"Senior\",\"season\":\"2026-2027\","
                + "\"accentColor\":\"#0EA5E9\",\"modules\":[\"effectif\",\"parcours\",\"video\"],\"sourceTeamId\":\"" + source + "\","
                + "\"pathIds\":[\"" + pathId + "\"],\"starterPath\":true}";
        call("POST", "/api/v1/generated-apps", coach, req, 403);
        call("POST", "/api/v1/generated-apps", admin, req.replace("#0EA5E9", "bleu"), 422);
        String r = call("POST", "/api/v1/generated-apps", admin, req, 201);
        assertEquals(2, (int) JsonPath.read(r, "$.paths"));
        // l'exercice et le schéma de basket ne sont pas transposés
        assertEquals(2, ((List<?>) JsonPath.read(r, "$.skipped")).size());
        String teamId = JsonPath.read(r, "$.app.teamId");
        String appId = JsonPath.read(r, "$.app.id");

        // l'équipe générée porte le sport fictif et la configuration de l'application
        String team = call("GET", "/api/v1/teams/" + teamId, admin, null, 200);
        assertEquals("aerocrosse", JsonPath.read(team, "$.sport.code"));
        assertEquals("#0EA5E9", JsonPath.read(team, "$.app.accentColor"));
        assertEquals(List.of("effectif", "parcours", "video"), JsonPath.read(team, "$.app.modules"));
        List<String> titles = JsonPath.read(call("GET", "/api/v1/teams/" + teamId + "/paths", admin, null, 200), "$[*].title");
        assertTrue(titles.contains("Premiers pas en aérocrosse"));
        String starter = JsonPath.read(call("GET", "/api/v1/teams/" + teamId + "/paths", admin, null, 200), "$[?(@.title == 'Premiers pas en aérocrosse')].id").toString();
        String play = call("GET", "/api/v1/paths/" + starter.replaceAll("[\\[\\]\"]", "") + "/play", admin, null, 200);
        assertTrue(play.contains("Gardien d'anneau"));
        assertTrue(play.contains("Combien de joueurs"));

        byte[] zip = mvc.perform(get("/api/v1/generated-apps/" + appId + "/package").header("Authorization", bearer(admin)))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition", "attachment; filename=\"aerocrosse-academie.bvapp.zip\""))
                .andReturn().getResponse().getContentAsByteArray();
        List<String> names = new ArrayList<>();
        String manifest = null;
        try (ZipInputStream in = new ZipInputStream(new ByteArrayInputStream(zip))) {
            for (ZipEntry e; (e = in.getNextEntry()) != null; ) {
                names.add(e.getName());
                if (e.getName().equals("manifest.json")) manifest = new String(in.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
            }
        }
        assertTrue(names.contains("sport-profile.json"));
        assertEquals(4, names.stream().filter(n -> n.startsWith("contents/")).count());
        assertEquals(2, names.stream().filter(n -> n.startsWith("paths/")).count());
        assertEquals("basketverse-app-package/1", JsonPath.read(manifest, "$.format"));
        assertEquals(1, ((List<?>) JsonPath.read(call("GET", "/api/v1/generated-apps", admin, null, 200), "$")).size());
    }
}
