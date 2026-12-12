package com.basketverse.backend.api;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Tableau tactique (F-TAC-04 à 06) : persistance des étapes, règles de cohérence et droits. */
@SpringBootTest
@ActiveProfiles("test")
@Transactional
class TacticApiTest extends ApiTestSupport {

    String teamId;
    String coach;

    /** Deux étapes : le 1 dribble vers l'aile, puis passe au 2. */
    static final String SYSTEM = """
            {"name":"Sortie de zone","category":"OFFENSE","family":"Systèmes","courtMode":"HALF","objective":"Test",
             "steps":[
              {"label":"Départ","durationMs":1500,
               "elements":[{"id":"p1","type":"PLAYER","x":0.62,"y":0.5,"label":"1"},
                           {"id":"p2","type":"PLAYER","x":0.85,"y":0.1,"label":"2","color":"#0ea5e9"},
                           {"id":"b","type":"BALL","x":0.63,"y":0.52,"holderId":"p1"},
                           {"id":"z","type":"ZONE_SHOT","x":0.9,"y":0.5,"w":0.05,"h":0.2}],
               "drawings":[{"id":"d1","type":"DRIBBLE","points":[0.62,0.5,0.7,0.3],"elementId":"p1"},
                           {"id":"t","type":"TEXT","points":[0.6,0.9],"text":"Lire l'aide"}]},
              {"label":"Passe","durationMs":1000,
               "elements":[{"id":"p1","type":"PLAYER","x":0.7,"y":0.3,"label":"1"},
                           {"id":"p2","type":"PLAYER","x":0.85,"y":0.1,"label":"2"},
                           {"id":"b","type":"BALL","x":0.71,"y":0.32,"holderId":"p1"}],
               "drawings":[{"id":"d2","type":"PASS","points":[0.71,0.32,0.85,0.1],"elementId":"b"}]}
             ]}""";

    @BeforeEach
    void team() throws Exception {
        coach = token("coach");
        teamId = JsonPath.read(mvc.perform(get("/api/v1/teams").header("Authorization", bearer(coach)))
                .andReturn().getResponse().getContentAsString(), "$[0].id");
    }

    private String create(String token, String body) throws Exception {
        String json = mvc.perform(post("/api/v1/teams/" + teamId + "/tactics").header("Authorization", bearer(token))
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return JsonPath.read(json, "$.id");
    }

    @Test
    void leSystemeDeDemonstrationEstLivreAvecSesEtapes() throws Exception {
        String list = mvc.perform(get("/api/v1/teams/" + teamId + "/tactics").header("Authorization", bearer(coach)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].name", hasItem("Horns : pick and roll")))
                .andReturn().getResponse().getContentAsString();
        java.util.List<String> ids = JsonPath.read(list, "$[?(@.name == 'Horns : pick and roll')].id");
        String id = ids.get(0);
        mvc.perform(get("/api/v1/tactics/" + id).header("Authorization", bearer(coach)))
                .andExpect(jsonPath("$.steps.length()").value(4))
                .andExpect(jsonPath("$.courtMode").value("HALF"))
                .andExpect(jsonPath("$.editable").value(true))
                .andExpect(jsonPath("$.totalDurationMs").value(7100))
                .andExpect(jsonPath("$.steps[1].drawings[0].type").value("DRIBBLE"))
                .andExpect(jsonPath("$.steps[3].elements[?(@.type == 'BALL')].holderId").value(hasItem("p5")));
    }

    @Test
    void creationModificationVersionDuplicationSuppression() throws Exception {
        String id = create(coach, SYSTEM);
        String detail = mvc.perform(get("/api/v1/tactics/" + id).header("Authorization", bearer(coach)))
                .andExpect(jsonPath("$.steps.length()").value(2))
                .andExpect(jsonPath("$.totalDurationMs").value(2500))
                .andExpect(jsonPath("$.steps[0].elements[1].color").value("#0ea5e9"))
                .andExpect(jsonPath("$.steps[0].elements[0].color").doesNotExist())
                .andExpect(jsonPath("$.steps[0].drawings[1].text").value("Lire l'aide"))
                .andReturn().getResponse().getContentAsString();
        int version = JsonPath.read(detail, "$.version");

        // Passage à 3 étapes (la dernière reprend la deuxième) puis retour à 1 étape
        String withVersion = SYSTEM.replace("\"steps\":[", "\"version\":" + version + ",\"steps\":[");
        String three = withVersion.substring(0, withVersion.lastIndexOf(']'))
                + ",{\"durationMs\":800,\"elements\":[],\"drawings\":[]}]}";
        String updated = mvc.perform(put("/api/v1/tactics/" + id).header("Authorization", bearer(coach))
                        .contentType(MediaType.APPLICATION_JSON).content(three))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.steps.length()").value(3))
                .andReturn().getResponse().getContentAsString();
        int v2 = JsonPath.read(updated, "$.version");

        // Version périmée : la modification concurrente n'est pas écrasée
        mvc.perform(put("/api/v1/tactics/" + id).header("Authorization", bearer(coach))
                        .contentType(MediaType.APPLICATION_JSON).content(three))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("STALE_VERSION"));

        String one = "{\"name\":\"Une étape\",\"category\":\"DEFENSE\",\"courtMode\":\"FULL\",\"version\":" + v2
                + ",\"steps\":[{\"durationMs\":1000,\"elements\":[],\"drawings\":[]}]}";
        mvc.perform(put("/api/v1/tactics/" + id).header("Authorization", bearer(coach))
                        .contentType(MediaType.APPLICATION_JSON).content(one))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.steps.length()").value(1))
                .andExpect(jsonPath("$.category").value("DEFENSE"));

        String copy = mvc.perform(post("/api/v1/tactics/" + id + "/duplicate").header("Authorization", bearer(coach)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("Une étape (copie)"))
                .andExpect(jsonPath("$.sourceId").value(id))
                .andReturn().getResponse().getContentAsString();
        String copyId = JsonPath.read(copy, "$.id");

        mvc.perform(delete("/api/v1/tactics/" + id).header("Authorization", bearer(coach))).andExpect(status().isNoContent());
        mvc.perform(get("/api/v1/tactics/" + id).header("Authorization", bearer(coach))).andExpect(status().isNotFound());
        mvc.perform(get("/api/v1/tactics/" + copyId).header("Authorization", bearer(coach))).andExpect(status().isOk());
    }

    @Test
    void coherenceDesEtapesVerifieeParLeServeur() throws Exception {
        String url = "/api/v1/teams/" + teamId + "/tactics";
        // Hors du terrain
        mvc.perform(post(url).header("Authorization", bearer(coach)).contentType(MediaType.APPLICATION_JSON)
                        .content(SYSTEM.replace("\"x\":0.62", "\"x\":1.62")))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
        // Identifiant en double
        mvc.perform(post(url).header("Authorization", bearer(coach)).contentType(MediaType.APPLICATION_JSON)
                        .content(SYSTEM.replace("\"id\":\"p2\",\"type\":\"PLAYER\",\"x\":0.85,\"y\":0.1,\"label\":\"2\",\"color\"",
                                "\"id\":\"p1\",\"type\":\"PLAYER\",\"x\":0.85,\"y\":0.1,\"label\":\"2\",\"color\"")))
                .andExpect(status().isUnprocessableContent()).andExpect(jsonPath("$.code").value("INVALID_SCENE"))
                .andExpect(jsonPath("$.detail").value(containsString("Étape 1")));
        // Tracé qui suit un élément absent
        mvc.perform(post(url).header("Authorization", bearer(coach)).contentType(MediaType.APPLICATION_JSON)
                        .content(SYSTEM.replace("\"elementId\":\"b\"", "\"elementId\":\"fantome\"")))
                .andExpect(status().isUnprocessableContent()).andExpect(jsonPath("$.detail").value(containsString("Étape 2")));
        // Ballon porté par un cône / zone sans dimensions
        mvc.perform(post(url).header("Authorization", bearer(coach)).contentType(MediaType.APPLICATION_JSON)
                        .content(SYSTEM.replace(",\"w\":0.05,\"h\":0.2", "")))
                .andExpect(status().isUnprocessableContent()).andExpect(jsonPath("$.detail").value(containsString("zone")));
        // Aucune étape
        mvc.perform(post(url).header("Authorization", bearer(coach)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Vide\",\"category\":\"OFFENSE\",\"courtMode\":\"FULL\",\"steps\":[]}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void droitsLectureEtEcriture() throws Exception {
        String id = create(token("adjoint"), SYSTEM);
        // Le joueur lit le système de son équipe, sans pouvoir le modifier
        String joueur = token("joueur");
        mvc.perform(get("/api/v1/tactics/" + id).header("Authorization", bearer(joueur)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.editable").value(false));
        mvc.perform(put("/api/v1/tactics/" + id).header("Authorization", bearer(joueur))
                        .contentType(MediaType.APPLICATION_JSON).content(SYSTEM.replace("\"steps\":[", "\"version\":0,\"steps\":[")))
                .andExpect(status().isForbidden());
        mvc.perform(delete("/api/v1/tactics/" + id).header("Authorization", bearer(joueur))).andExpect(status().isForbidden());
        // La préparatrice physique n'écrit pas de systèmes
        mvc.perform(post("/api/v1/teams/" + teamId + "/tactics").header("Authorization", bearer(token("prepa")))
                        .contentType(MediaType.APPLICATION_JSON).content(SYSTEM))
                .andExpect(status().isForbidden());
        // Un utilisateur sans équipe ne voit rien
        String visiteur = token("visiteur");
        mvc.perform(get("/api/v1/teams/" + teamId + "/tactics").header("Authorization", bearer(visiteur))).andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/tactics/" + id).header("Authorization", bearer(visiteur))).andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/tactics/" + id + "/duplicate").header("Authorization", bearer(visiteur))).andExpect(status().isForbidden());
    }
}
