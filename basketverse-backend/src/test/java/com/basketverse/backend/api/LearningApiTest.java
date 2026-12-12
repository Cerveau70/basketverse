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
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Parcours multimédia (F-GEN-03, 06, 07) et piste de commentaire / sous-titres (F-VID-09). */
@SpringBootTest
@ActiveProfiles("test")
@Transactional
class LearningApiTest extends ApiTestSupport {

    String teamId;
    String coach;

    @BeforeEach
    void team() throws Exception {
        coach = token("coach");
        teamId = JsonPath.read(json("GET", "/api/v1/teams", coach, null, 200), "$[0].id");
    }

    private String json(String method, String url, String token, String body, int expected) throws Exception {
        var req = switch (method) {
            case "POST" -> post(url);
            case "PUT" -> put(url);
            case "DELETE" -> delete(url);
            default -> get(url);
        };
        var r = mvc.perform(req.header("Authorization", bearer(token)).contentType(MediaType.APPLICATION_JSON).content(body == null ? "" : body)).andReturn().getResponse();
        if (r.getStatus() != expected) throw new AssertionError(method + " " + url + " : " + r.getStatus() + " " + r.getContentAsString());
        return r.getContentAsString();
    }

    /** Faux OGG : signature « OggS ». */
    static byte[] ogg(int size) {
        byte[] b = new byte[size];
        b[0] = 'O'; b[1] = 'g'; b[2] = 'g'; b[3] = 'S';
        for (int i = 4; i < size; i++) b[i] = (byte) (i % 97);
        return b;
    }

    private String uploadAudio() throws Exception {
        return JsonPath.read(mvc.perform(post("/api/v1/teams/" + teamId + "/media?kind=AUDIO&title=Commentaire&consent=true&durationMs=4000")
                        .header("Authorization", bearer(coach)).contentType("audio/ogg").content(ogg(3000)))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString(), "$.id");
    }

    @Test
    void contenusVersionnesEtReutilisables() throws Exception {
        String c = json("POST", "/api/v1/teams/" + teamId + "/contents", coach,
                "{\"kind\":\"TEXT\",\"title\":\"Règles\",\"body\":{\"markdown\":\"v1\",\"ignored\":true}}", 201);
        String id = JsonPath.read(c, "$.id");
        assertEquals(1, (int) JsonPath.read(c, "$.currentVersion"));
        assertFalse(((java.util.Map<?, ?>) JsonPath.read(c, "$.body")).containsKey("ignored"));
        // même corps : pas de nouvelle version ; corps modifié : version 2, la 1 reste lisible
        json("PUT", "/api/v1/contents/" + id, coach, "{\"kind\":\"TEXT\",\"title\":\"Règles du jeu\",\"body\":{\"markdown\":\"v1\"}}", 200);
        String v2 = json("PUT", "/api/v1/contents/" + id, coach, "{\"kind\":\"TEXT\",\"title\":\"Règles du jeu\",\"body\":{\"markdown\":\"v2\"}}", 200);
        assertEquals(2, (int) JsonPath.read(v2, "$.currentVersion"));
        assertEquals("v1", JsonPath.read(json("GET", "/api/v1/contents/" + id + "/versions/1", coach, null, 200), "$.markdown"));

        // un même contenu dans deux parcours, l'un épinglé sur la version 1
        String p1 = json("POST", "/api/v1/teams/" + teamId + "/paths", coach,
                "{\"title\":\"A\",\"published\":true,\"steps\":[{\"contentId\":\"" + id + "\",\"pinnedVersion\":1}]}", 201);
        json("POST", "/api/v1/teams/" + teamId + "/paths", coach, "{\"title\":\"B\",\"published\":true,\"steps\":[{\"contentId\":\"" + id + "\"}]}", 201);
        assertEquals(1, (int) JsonPath.read(p1, "$.steps[0].effectiveVersion"));
        assertEquals("v1", JsonPath.read(json("GET", "/api/v1/paths/" + JsonPath.read(p1, "$.id") + "/play", coach, null, 200), "$.steps[0].body.markdown"));
        // contenu utilisé : suppression refusée
        json("DELETE", "/api/v1/contents/" + id, coach, null, 409);

        // corps invalides selon la nature
        json("POST", "/api/v1/teams/" + teamId + "/contents", coach,
                "{\"kind\":\"QUIZ\",\"title\":\"Q\",\"body\":{\"questions\":[{\"prompt\":\"?\",\"choices\":[\"a\"],\"answer\":0}]}}", 422);
        json("POST", "/api/v1/teams/" + teamId + "/contents", coach,
                "{\"kind\":\"AUDIO\",\"title\":\"S\",\"body\":{\"mediaId\":\"" + java.util.UUID.randomUUID() + "\"}}", 422);
        String audio = uploadAudio();
        json("POST", "/api/v1/teams/" + teamId + "/contents", coach,
                "{\"kind\":\"AUDIO\",\"title\":\"Son\",\"body\":{\"mediaId\":\"" + audio + "\",\"transcript\":\"Bonjour\"}}", 201);
        // un joueur ne crée pas de contenu
        json("POST", "/api/v1/teams/" + teamId + "/contents", token("joueur"), "{\"kind\":\"TEXT\",\"title\":\"X\",\"body\":{\"markdown\":\"x\"}}", 403);
    }

    @Test
    void progressionDuJoueurCalculeeParLeServeur() throws Exception {
        String joueur = token("joueur");
        List<String> paths = JsonPath.read(json("GET", "/api/v1/teams/" + teamId + "/paths", joueur, null, 200), "$[*].id");
        assertEquals(1, paths.size());
        String pathId = paths.getFirst();
        String play = json("GET", "/api/v1/paths/" + pathId + "/play", joueur, null, 200);
        List<String> kinds = JsonPath.read(play, "$.steps[*].kind");
        assertEquals(List.of("TEXT", "SCHEMA", "EXERCISE", "QUIZ"), kinds);
        // les bonnes réponses ne sont jamais envoyées au joueur
        assertFalse(play.contains("\"answer\""));
        String text = JsonPath.read(play, "$.steps[0].id");
        String quiz = JsonPath.read(play, "$.steps[3].id");

        // temps minimal de 20 s non atteint
        json("POST", "/api/v1/paths/" + pathId + "/steps/" + text + "/complete", joueur, null, 422);
        // un envoi est plafonné à 120 s
        String t = json("POST", "/api/v1/paths/" + pathId + "/steps/" + text + "/time", joueur, "{\"seconds\":900}", 200);
        assertEquals(120, (int) JsonPath.read(t, "$.secondsSpent"));
        assertEquals("DONE", JsonPath.read(json("POST", "/api/v1/paths/" + pathId + "/steps/" + text + "/complete", joueur, null, 200), "$.status"));

        // quiz : 1/3 échoue, 3/3 réussit ; le meilleur score est gardé
        json("POST", "/api/v1/paths/" + pathId + "/steps/" + quiz + "/complete", joueur, null, 422);
        String r1 = json("POST", "/api/v1/paths/" + pathId + "/steps/" + quiz + "/quiz", joueur, "{\"answers\":[0,0,1]}", 200);
        assertEquals(1, (int) JsonPath.read(r1, "$.score"));
        assertFalse(JsonPath.<Boolean>read(r1, "$.passed"));
        String r2 = json("POST", "/api/v1/paths/" + pathId + "/steps/" + quiz + "/quiz", joueur, "{\"answers\":[0,1,0]}", 200);
        assertTrue(JsonPath.<Boolean>read(r2, "$.passed"));
        json("POST", "/api/v1/paths/" + pathId + "/steps/" + quiz + "/quiz", joueur, "{\"answers\":[0]}", 400);

        String after = json("GET", "/api/v1/paths/" + pathId + "/play", joueur, null, 200);
        assertEquals(2, (int) JsonPath.read(after, "$.stepsDone"));
        assertEquals(2, (int) JsonPath.read(after, "$.steps[3].progress.attempts"));
        assertEquals(3, (int) JsonPath.read(after, "$.steps[3].progress.quizScore"));

        // suivi de l'encadrement ; l'entraîneur ne laisse pas de progression
        String prog = json("GET", "/api/v1/paths/" + pathId + "/progress", coach, null, 200);
        assertEquals(2, (int) JsonPath.read(prog, "$[0].stepsDone"));
        assertEquals(100, (int) JsonPath.read(prog, "$[0].quizPercent"));
        json("POST", "/api/v1/paths/" + pathId + "/steps/" + text + "/time", coach, "{\"seconds\":5}", 403);
        json("GET", "/api/v1/paths/" + pathId + "/progress", joueur, null, 403);

        // parcours dépublié : invisible pour le joueur
        String full = json("GET", "/api/v1/paths/" + pathId, coach, null, 200);
        int version = JsonPath.read(full, "$.version");
        List<String> contentIds = JsonPath.read(full, "$.steps[*].contentId");
        List<String> stepIds = JsonPath.read(full, "$.steps[*].id");
        StringBuilder steps = new StringBuilder();
        for (int i = 0; i < stepIds.size(); i++) {
            if (i > 0) steps.append(',');
            steps.append("{\"stepId\":\"").append(stepIds.get(i)).append("\",\"contentId\":\"").append(contentIds.get(i)).append("\"}");
        }
        json("PUT", "/api/v1/paths/" + pathId, coach, "{\"title\":\"Brouillon\",\"published\":false,\"version\":" + version + ",\"steps\":[" + steps + "]}", 200);
        json("PUT", "/api/v1/paths/" + pathId, coach, "{\"title\":\"X\",\"published\":false,\"version\":" + version + ",\"steps\":[]}", 409);
        assertEquals(0, ((List<?>) JsonPath.read(json("GET", "/api/v1/teams/" + teamId + "/paths", joueur, null, 200), "$")).size());
        json("GET", "/api/v1/paths/" + pathId + "/play", joueur, null, 404);
        // les étapes conservées gardent la progression
        assertEquals(2, (int) JsonPath.read(json("GET", "/api/v1/paths/" + pathId + "/progress", coach, null, 200), "$[0].stepsDone"));
    }

    @Test
    void pisteDeCommentaireEtSousTitres() throws Exception {
        byte[] mp4 = VideoApiTest.mp4(2000);
        String video = JsonPath.read(mvc.perform(post("/api/v1/teams/" + teamId + "/videos?title=V&consent=true&durationMs=6000")
                .header("Authorization", bearer(coach)).contentType("video/mp4").content(mp4)).andReturn().getResponse().getContentAsString(), "$.id");
        String audio = uploadAudio();
        // les sons n'apparaissent pas parmi les vidéos
        assertEquals(1, ((List<?>) JsonPath.read(json("GET", "/api/v1/teams/" + teamId + "/videos", coach, null, 200), "$")).size());
        assertEquals(audio, JsonPath.read(json("GET", "/api/v1/teams/" + teamId + "/media?kind=AUDIO", coach, null, 200), "$[0].id"));

        String base = "{\"title\":\"Commentée\",\"overlays\":[],\"markers\":[],";
        String created = json("POST", "/api/v1/videos/" + video + "/annotations", coach, base
                + "\"commentaryMediaId\":\"" + audio + "\",\"commentaryOffset\":0.5,"
                + "\"captions\":[{\"start\":3,\"end\":4.5,\"text\":\"Le pivot monte\"},{\"start\":0.5,\"end\":2,\"text\":\"Écran\"}]}", 201);
        assertEquals(audio, JsonPath.read(created, "$.commentaryMediaId"));
        assertEquals("Écran", JsonPath.read(created, "$.captions[0].text"));
        // sous-titre hors de la vidéo ou à l'envers ; commentaire qui n'est pas un son
        json("POST", "/api/v1/videos/" + video + "/annotations", coach, base + "\"captions\":[{\"start\":8,\"end\":9,\"text\":\"x\"}]}", 422);
        json("POST", "/api/v1/videos/" + video + "/annotations", coach, base + "\"captions\":[{\"start\":2,\"end\":1,\"text\":\"x\"}]}", 422);
        json("POST", "/api/v1/videos/" + video + "/annotations", coach, base + "\"commentaryMediaId\":\"" + video + "\"}", 422);
        // fichier son reconnu par sa signature
        mvc.perform(post("/api/v1/teams/" + teamId + "/media?kind=AUDIO&title=X&consent=true").header("Authorization", bearer(coach))
                .contentType("audio/ogg").content("pas un son".getBytes())).andExpect(status().isUnsupportedMediaType());
    }
}
