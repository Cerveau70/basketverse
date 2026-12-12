package com.basketverse.backend.api;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Module Effectif (F-EFF-01 à F-EFF-04) : règles et droits vérifiés par le serveur. Chaque test est annulé à la fin. */
@SpringBootTest
@ActiveProfiles("test")
@Transactional
class PlayerApiTest extends ApiTestSupport {

    String teamId;
    String coach;

    static final String NEW_PLAYER = """
            {"firstName":" Awa ","lastName":"Diomandé","jerseyNumber":99,"heightCm":185,"dominantHand":"LEFT",
             "squadRole":"SUBSTITUTE","joinedOn":"2026-12-01","positions":[{"code":"sf","main":true},{"code":"sg","main":false}],
             "objectives":"Tir à 3 points : 38 %"}""";

    @BeforeEach
    void team() throws Exception {
        coach = token("coach");
        teamId = JsonPath.read(mvc.perform(get("/api/v1/teams").header("Authorization", bearer(coach)))
                .andReturn().getResponse().getContentAsString(), "$[0].id");
    }

    private String create(String body) throws Exception {
        String json = mvc.perform(post("/api/v1/teams/" + teamId + "/players").header("Authorization", bearer(coach))
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return JsonPath.read(json, "$.id");
    }

    @Test
    void lEntraineurCreeModifieEtSupprimeUnJoueur() throws Exception {
        String id = create(NEW_PLAYER);
        mvc.perform(get("/api/v1/players/" + id).header("Authorization", bearer(coach)))
                .andExpect(jsonPath("$.firstName").value("Awa"))
                .andExpect(jsonPath("$.status").value("SUBSTITUTE"))
                .andExpect(jsonPath("$.positions[0].code").value("sf"))
                .andExpect(jsonPath("$.positions[0].main").value(true))
                .andExpect(jsonPath("$.versatile").value(true))
                .andExpect(jsonPath("$.objectives").value("Tir à 3 points : 38 %"));

        mvc.perform(put("/api/v1/players/" + id).header("Authorization", bearer(coach)).contentType(MediaType.APPLICATION_JSON)
                        .content(NEW_PLAYER.replace("SUBSTITUTE", "STARTER").replace("\"jerseyNumber\":99", "\"jerseyNumber\":98")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.squadRole").value("STARTER"))
                .andExpect(jsonPath("$.jerseyNumber").value(98));

        // Historique : création puis modification (rôle et numéro)
        mvc.perform(get("/api/v1/players/" + id + "/history").header("Authorization", bearer(coach)))
                .andExpect(jsonPath("$[0].kind").value("UPDATED"))
                .andExpect(jsonPath("$[0].summary").value(containsString("titulaire")))
                .andExpect(jsonPath("$[1].kind").value("CREATED"));

        mvc.perform(delete("/api/v1/players/" + id).header("Authorization", bearer(coach))).andExpect(status().isNoContent());
        mvc.perform(get("/api/v1/players/" + id).header("Authorization", bearer(coach))).andExpect(status().isNotFound());
    }

    @Test
    void reglesDeLaFicheVerifieesParLeServeur() throws Exception {
        String url = "/api/v1/teams/" + teamId + "/players";
        // Numéro déjà porté (n° 4 : Kofi Mensah)
        mvc.perform(post(url).header("Authorization", bearer(coach)).contentType(MediaType.APPLICATION_JSON)
                        .content(NEW_PLAYER.replace("\"jerseyNumber\":99", "\"jerseyNumber\":4")))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("JERSEY_TAKEN"));
        // Poste absent du profil de sport
        mvc.perform(post(url).header("Authorization", bearer(coach)).contentType(MediaType.APPLICATION_JSON)
                        .content(NEW_PLAYER.replace("\"code\":\"sf\"", "\"code\":\"goal\"")))
                .andExpect(status().isUnprocessableContent()).andExpect(jsonPath("$.code").value("INVALID_POSITIONS"));
        // Deux postes principaux
        mvc.perform(post(url).header("Authorization", bearer(coach)).contentType(MediaType.APPLICATION_JSON)
                        .content(NEW_PLAYER.replace("\"main\":false", "\"main\":true")))
                .andExpect(status().isUnprocessableContent()).andExpect(jsonPath("$.code").value("INVALID_POSITIONS"));
        // Validation des champs
        mvc.perform(post(url).header("Authorization", bearer(coach)).contentType(MediaType.APPLICATION_JSON)
                        .content(NEW_PLAYER.replace("\"heightCm\":185", "\"heightCm\":20").replace("\"lastName\":\"Diomandé\"", "\"lastName\":\"\"")))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
        // Un compte joueur relié à la fiche empêche la suppression
        List<String> sept = JsonPath.read(mvc.perform(get(url).header("Authorization", bearer(coach))).andReturn().getResponse().getContentAsString(),
                "$[?(@.jerseyNumber == 30)].id");
        mvc.perform(delete("/api/v1/players/" + sept.get(0)).header("Authorization", bearer(coach)))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("PLAYER_HAS_ACCOUNT"));
    }

    @Test
    void droitsParRole() throws Exception {
        String id = create(NEW_PLAYER);
        String url = "/api/v1/teams/" + teamId + "/players";
        // Adjoint, préparateur, joueur : pas de modification de l'effectif
        for (String who : List.of("adjoint", "prepa", "joueur")) {
            mvc.perform(post(url).header("Authorization", bearer(token(who))).contentType(MediaType.APPLICATION_JSON).content(NEW_PLAYER))
                    .andExpect(status().isForbidden());
            mvc.perform(delete("/api/v1/players/" + id).header("Authorization", bearer(token(who)))).andExpect(status().isForbidden());
        }
        String unavailability = """
                {"reason":"ILLNESS","startDate":"2026-12-01","expectedReturn":"2026-12-04"}""";
        // Le préparateur physique gère les indisponibilités ; l'adjoint et le joueur non
        mvc.perform(post("/api/v1/players/" + id + "/unavailabilities").header("Authorization", bearer(token("prepa")))
                .contentType(MediaType.APPLICATION_JSON).content(unavailability)).andExpect(status().isCreated());
        for (String who : List.of("adjoint", "joueur")) {
            mvc.perform(post("/api/v1/players/" + id + "/unavailabilities").header("Authorization", bearer(token(who)))
                    .contentType(MediaType.APPLICATION_JSON).content(unavailability)).andExpect(status().isForbidden());
        }
        // Un joueur ne lit ni la fiche, ni l'historique, ni les absences d'un autre (R-05)
        String joueur = token("joueur");
        mvc.perform(get("/api/v1/players/" + id + "/history").header("Authorization", bearer(joueur))).andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/players/" + id + "/unavailabilities").header("Authorization", bearer(joueur))).andExpect(status().isForbidden());
    }

    @Test
    void uneIndisponibiliteEnCoursRendLeJoueurIndisponiblePartout() throws Exception {
        String id = create(NEW_PLAYER);
        String json = mvc.perform(post("/api/v1/players/" + id + "/unavailabilities").header("Authorization", bearer(coach))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"INJURY\",\"note\":\"Genou\",\"startDate\":\"2026-01-01\",\"expectedReturn\":\"2099-01-01\"}"))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.active").value(true))
                .andReturn().getResponse().getContentAsString();
        String uid = JsonPath.read(json, "$.id");

        mvc.perform(get("/api/v1/players/" + id).header("Authorization", bearer(coach)))
                .andExpect(jsonPath("$.status").value("UNAVAILABLE"))
                .andExpect(jsonPath("$.squadRole").value("SUBSTITUTE"))
                .andExpect(jsonPath("$.currentUnavailability.reason").value("INJURY"));
        // Tableau de bord : 19 joueurs dont 4 indisponibles (les 3 blessés de l'effectif et le nouveau)
        mvc.perform(get("/api/v1/teams/" + teamId + "/dashboard").header("Authorization", bearer(coach)))
                .andExpect(jsonPath("$.roster.total").value(19))
                .andExpect(jsonPath("$.roster.unavailable").value(4))
                .andExpect(jsonPath("$.roster.unavailablePlayers[*].jerseyNumber").value(hasItem(99)));

        // Fin de l'absence hier : le joueur redevient disponible
        mvc.perform(put("/api/v1/unavailabilities/" + uid).header("Authorization", bearer(coach)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"INJURY\",\"startDate\":\"2026-01-01\",\"endDate\":\"2026-01-31\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.active").value(false));
        mvc.perform(get("/api/v1/players/" + id).header("Authorization", bearer(coach)))
                .andExpect(jsonPath("$.status").value("SUBSTITUTE"))
                .andExpect(jsonPath("$.currentUnavailability").doesNotExist());

        // Dates incohérentes refusées
        mvc.perform(post("/api/v1/players/" + id + "/unavailabilities").header("Authorization", bearer(coach)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"OTHER\",\"startDate\":\"2026-05-10\",\"endDate\":\"2026-05-01\"}"))
                .andExpect(status().isUnprocessableContent()).andExpect(jsonPath("$.code").value("INVALID_DATES"));

        mvc.perform(delete("/api/v1/unavailabilities/" + uid).header("Authorization", bearer(coach))).andExpect(status().isNoContent());
        mvc.perform(get("/api/v1/players/" + id + "/unavailabilities").header("Authorization", bearer(coach)))
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void photoVerifieeParSaSignature() throws Exception {
        String id = create(NEW_PLAYER);
        byte[] png = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13, 'I', 'H', 'D', 'R'};
        mvc.perform(put("/api/v1/players/" + id + "/photo").header("Authorization", bearer(coach))
                .contentType(MediaType.IMAGE_PNG).content(png)).andExpect(status().isNoContent());
        mvc.perform(get("/api/v1/players/" + id + "/photo").header("Authorization", bearer(coach)))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Type", "image/png"))
                .andExpect(content().bytes(png));
        mvc.perform(get("/api/v1/players/" + id).header("Authorization", bearer(coach))).andExpect(jsonPath("$.hasPhoto").value(true));

        // Un exécutable annoncé comme image est refusé
        mvc.perform(put("/api/v1/players/" + id + "/photo").header("Authorization", bearer(coach))
                        .contentType(MediaType.IMAGE_JPEG).content("MZ\u0090 pas une image".getBytes()))
                .andExpect(status().isUnsupportedMediaType()).andExpect(jsonPath("$.code").value("UNSUPPORTED_IMAGE"));
        // Le joueur n'a pas accès à la photo d'un autre
        mvc.perform(get("/api/v1/players/" + id + "/photo").header("Authorization", bearer(token("joueur")))).andExpect(status().isForbidden());

        mvc.perform(delete("/api/v1/players/" + id + "/photo").header("Authorization", bearer(coach))).andExpect(status().isNoContent());
        mvc.perform(get("/api/v1/players/" + id + "/photo").header("Authorization", bearer(coach))).andExpect(status().isNotFound());
        assertThat(true).isTrue();
    }
}
