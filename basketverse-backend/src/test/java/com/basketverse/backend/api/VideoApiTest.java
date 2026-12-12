package com.basketverse.backend.api;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Module vidéo (F-VID-01 à 08) : import contrôlé, lecture par plages avec adresse signée, annotations et droits.
 * Profil de test : 200 000 octets par fichier, 300 000 par équipe.
 */
@SpringBootTest
@ActiveProfiles("test")
@Transactional
class VideoApiTest extends ApiTestSupport {

    String teamId;
    String coach;

    /** Faux MP4 : signature « ftyp » suivie de données. */
    static byte[] mp4(int size) {
        byte[] b = new byte[size];
        byte[] head = {0, 0, 0, 0x18, 'f', 't', 'y', 'p', 'i', 's', 'o', 'm'};
        System.arraycopy(head, 0, b, 0, head.length);
        for (int i = head.length; i < size; i++) b[i] = (byte) (i % 251);
        return b;
    }

    static final String ANNOTATION = """
            {"title":"Pick and roll","interpolation":"smooth",
             "overlays":[
               {"type":"point","color":"#ff7a00","size":22,"label":"Meneur","keyframes":[{"x":0.2,"y":0.5,"t":0.5},{"x":0.4,"y":0.6,"t":2}]},
               {"type":"curve","color":"#0ea5e9","size":4,"style":"arrow","kind":"pass","reveal":"progressive",
                "keyframes":[{"x":0.4,"y":0.6,"t":3},{"x":0.7,"y":0.3,"t":2.5}]}
             ],
             "markers":[{"t":4,"label":"Tir"},{"t":1,"label":"Écran","color":"#16a34a"}]}""";

    @BeforeEach
    void team() throws Exception {
        coach = token("coach");
        teamId = JsonPath.read(mvc.perform(get("/api/v1/teams").header("Authorization", bearer(coach)))
                .andReturn().getResponse().getContentAsString(), "$[0].id");
    }

    private String upload(String token, byte[] body, String query) throws Exception {
        String json = mvc.perform(post("/api/v1/teams/" + teamId + "/videos?" + query).header("Authorization", bearer(token))
                        .contentType("video/mp4").content(body))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return JsonPath.read(json, "$.id");
    }

    @Test
    void importPuisLectureParPlagesAvecAdresseSignee() throws Exception {
        byte[] video = mp4(5000);
        String id = upload(coach, video, "title=Match-U18&consent=true&fileName=match.mp4&durationMs=6000&width=1280&height=720&fps=30");
        mvc.perform(get("/api/v1/teams/" + teamId + "/videos").header("Authorization", bearer(coach)))
                .andExpect(jsonPath("$[0].id").value(id))
                .andExpect(jsonPath("$[0].title").value("Match-U18"))
                .andExpect(jsonPath("$[0].contentType").value("video/mp4"))
                .andExpect(jsonPath("$[0].sizeBytes").value(5000))
                .andExpect(jsonPath("$[0].durationMs").value(6000))
                .andExpect(jsonPath("$[0].editable").value(true));

        String url = JsonPath.read(mvc.perform(get("/api/v1/videos/" + id + "/stream-url").header("Authorization", bearer(coach)))
                .andExpect(jsonPath("$.url").value(startsWith("/api/v1/videos/" + id + "/stream?st=")))
                .andReturn().getResponse().getContentAsString(), "$.url");

        // Plage demandée par le lecteur pendant un déplacement dans la vidéo, sans en-tête Authorization
        byte[] part = mvc.perform(get(url).header("Range", "bytes=100-199"))
                .andExpect(status().isPartialContent())
                .andExpect(header().string("Content-Range", "bytes 100-199/5000"))
                .andExpect(header().string("Content-Type", "video/mp4"))
                .andReturn().getResponse().getContentAsByteArray();
        org.junit.jupiter.api.Assertions.assertArrayEquals(java.util.Arrays.copyOfRange(video, 100, 200), part);
        mvc.perform(get(url)).andExpect(status().isOk()).andExpect(content().bytes(video));

        // Adresse falsifiée, absente ou pour une autre vidéo : refusée
        mvc.perform(get(url + "x")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/videos/" + id + "/stream")).andExpect(status().isBadRequest());
        String other = upload(coach, mp4(3000), "title=Autre&consent=true");
        mvc.perform(get(url.replace(id + "/stream", other + "/stream"))).andExpect(status().isUnauthorized());

        mvc.perform(delete("/api/v1/videos/" + id).header("Authorization", bearer(coach))).andExpect(status().isNoContent());
        mvc.perform(get(url).header("Range", "bytes=0-9")).andExpect(status().isNotFound());
    }

    @Test
    void importControle() throws Exception {
        String url = "/api/v1/teams/" + teamId + "/videos?title=T";
        // Consentement des joueurs filmés obligatoire
        mvc.perform(post(url).header("Authorization", bearer(coach)).contentType("video/mp4").content(mp4(1000)))
                .andExpect(status().isUnprocessableContent()).andExpect(jsonPath("$.code").value("CONSENT_REQUIRED"));
        // Type reconnu par la signature, pas par l'en-tête
        mvc.perform(post(url + "&consent=true").header("Authorization", bearer(coach)).contentType("video/mp4")
                        .content("ceci n'est pas une vidéo".getBytes(StandardCharsets.UTF_8)))
                .andExpect(status().isUnsupportedMediaType()).andExpect(jsonPath("$.code").value("UNSUPPORTED_VIDEO"));
        // Taille maximale par fichier
        mvc.perform(post(url + "&consent=true").header("Authorization", bearer(coach)).contentType("video/mp4").content(mp4(250_000)))
                .andExpect(status().isPayloadTooLarge()).andExpect(jsonPath("$.code").value("FILE_TOO_LARGE"));
        // Quota de l'équipe
        upload(coach, mp4(180_000), "title=Gros&consent=true");
        mvc.perform(post(url + "&consent=true").header("Authorization", bearer(coach)).contentType("video/mp4").content(mp4(150_000)))
                .andExpect(status().isPayloadTooLarge()).andExpect(jsonPath("$.code").value("QUOTA_EXCEEDED"));
        mvc.perform(get("/api/v1/teams/" + teamId + "/videos/usage").header("Authorization", bearer(coach)))
                .andExpect(jsonPath("$.usedBytes").value(180_000)).andExpect(jsonPath("$.quotaBytes").value(300_000));
    }

    @Test
    void annotationsVersionneesEtValidees() throws Exception {
        String id = upload(coach, mp4(2000), "title=Analyse&consent=true&durationMs=6000");
        String created = mvc.perform(post("/api/v1/videos/" + id + "/annotations").header("Authorization", bearer(coach))
                        .contentType(MediaType.APPLICATION_JSON).content(ANNOTATION))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.overlays.length()").value(2))
                .andExpect(jsonPath("$.overlays[0].label").value("Meneur"))
                // images-clés triées par le serveur
                .andExpect(jsonPath("$.overlays[1].keyframes[0].t").value(2.5))
                // marqueurs triés
                .andExpect(jsonPath("$.markers[0].label").value("Écran"))
                .andReturn().getResponse().getContentAsString();
        String aid = JsonPath.read(created, "$.id");
        int version = JsonPath.read(created, "$.version");
        mvc.perform(get("/api/v1/teams/" + teamId + "/videos").header("Authorization", bearer(coach)))
                .andExpect(jsonPath("$[0].annotationCount").value(1));

        String updated = ANNOTATION.replace("\"title\":\"Pick and roll\"", "\"title\":\"PnR\",\"version\":" + version);
        mvc.perform(put("/api/v1/annotations/" + aid).header("Authorization", bearer(coach)).contentType(MediaType.APPLICATION_JSON).content(updated))
                .andExpect(status().isOk()).andExpect(jsonPath("$.title").value("PnR"));
        mvc.perform(put("/api/v1/annotations/" + aid).header("Authorization", bearer(coach)).contentType(MediaType.APPLICATION_JSON).content(updated))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("STALE_VERSION"));

        String url = "/api/v1/videos/" + id + "/annotations";
        // Courbe à une seule image-clé
        mvc.perform(post(url).header("Authorization", bearer(coach)).contentType(MediaType.APPLICATION_JSON)
                        .content(ANNOTATION.replace(",{\"x\":0.7,\"y\":0.3,\"t\":2.5}", "")))
                .andExpect(status().isUnprocessableContent()).andExpect(jsonPath("$.code").value("INVALID_OVERLAY"));
        // Image-clé au-delà de la fin de la vidéo (6 s)
        mvc.perform(post(url).header("Authorization", bearer(coach)).contentType(MediaType.APPLICATION_JSON)
                        .content(ANNOTATION.replace("\"t\":2}", "\"t\":60}")))
                .andExpect(status().isUnprocessableContent()).andExpect(jsonPath("$.detail").value(containsString("Meneur")));
        // Hors de l'image
        mvc.perform(post(url).header("Authorization", bearer(coach)).contentType(MediaType.APPLICATION_JSON)
                        .content(ANNOTATION.replace("\"x\":0.2", "\"x\":1.2")))
                .andExpect(status().isBadRequest());

        mvc.perform(delete("/api/v1/annotations/" + aid).header("Authorization", bearer(coach))).andExpect(status().isNoContent());
        mvc.perform(get(url).header("Authorization", bearer(coach))).andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void droits() throws Exception {
        String id = upload(token("adjoint"), mp4(1500), "title=Adjoint&consent=true");
        String joueur = token("joueur");
        // Le joueur regarde les vidéos de son équipe…
        mvc.perform(get("/api/v1/teams/" + teamId + "/videos").header("Authorization", bearer(joueur)))
                .andExpect(jsonPath("$[0].editable").value(false));
        String url = JsonPath.read(mvc.perform(get("/api/v1/videos/" + id + "/stream-url").header("Authorization", bearer(joueur)))
                .andReturn().getResponse().getContentAsString(), "$.url");
        mvc.perform(get(url).header("Range", "bytes=0-9")).andExpect(status().isPartialContent());
        // … sans importer ni annoter
        mvc.perform(post("/api/v1/teams/" + teamId + "/videos?title=X&consent=true").header("Authorization", bearer(joueur))
                .contentType("video/mp4").content(mp4(1000))).andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/videos/" + id + "/annotations").header("Authorization", bearer(joueur))
                .contentType(MediaType.APPLICATION_JSON).content(ANNOTATION)).andExpect(status().isForbidden());
        mvc.perform(delete("/api/v1/videos/" + id).header("Authorization", bearer(joueur))).andExpect(status().isForbidden());
        // La préparatrice physique importe (vidéos de geste technique)
        upload(token("prepa"), mp4(1200), "title=Geste&consent=true");
        // Sans équipe : rien
        String visiteur = token("visiteur");
        mvc.perform(get("/api/v1/teams/" + teamId + "/videos").header("Authorization", bearer(visiteur))).andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/videos/" + id + "/stream-url").header("Authorization", bearer(visiteur))).andExpect(status().isForbidden());
    }
}
