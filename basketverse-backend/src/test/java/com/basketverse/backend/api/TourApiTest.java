package com.basketverse.backend.api;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Visites guidées par rôle (F-IMM-03) : état « déjà vue » retenu par utilisateur. */
@SpringBootTest
@ActiveProfiles("test")
class TourApiTest extends ApiTestSupport {

    @Test
    void laVisiteVueEstRetenuePourLUtilisateurSeulement() throws Exception {
        String adjoint = token("adjoint");
        mvc.perform(get("/api/v1/me/tours").header("Authorization", bearer(adjoint))).andExpect(status().isOk()).andExpect(jsonPath("$").isEmpty());
        mvc.perform(put("/api/v1/me/tours/ASSISTANT_COACH-1").header("Authorization", bearer(adjoint))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"outcome\":\"SKIPPED\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.outcome").value("SKIPPED"));
        // Relancée puis suivie jusqu'au bout : l'issue est mise à jour, sans doublon
        mvc.perform(put("/api/v1/me/tours/ASSISTANT_COACH-1").header("Authorization", bearer(adjoint))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"outcome\":\"COMPLETED\"}"))
                .andExpect(status().isOk());
        mvc.perform(get("/api/v1/me/tours").header("Authorization", bearer(adjoint)))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].key").value("ASSISTANT_COACH-1"))
                .andExpect(jsonPath("$[0].outcome").value("COMPLETED"));
        // Propre à chaque utilisateur
        mvc.perform(get("/api/v1/me/tours").header("Authorization", bearer(token("prepa")))).andExpect(jsonPath("$").isEmpty());
        // Clé ou issue invalides refusées
        mvc.perform(put("/api/v1/me/tours/../../x").header("Authorization", bearer(adjoint))
                .contentType(MediaType.APPLICATION_JSON).content("{\"outcome\":\"COMPLETED\"}")).andExpect(status().is4xxClientError());
        mvc.perform(put("/api/v1/me/tours/PLAYER-1").header("Authorization", bearer(adjoint))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"outcome\":\"PEUT-ETRE\"}"))
                .andExpect(status().isUnprocessableContent()).andExpect(jsonPath("$.code").value("INVALID_OUTCOME"));
        mvc.perform(get("/api/v1/me/tours")).andExpect(status().isUnauthorized());
    }
}
