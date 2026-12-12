package com.basketverse.backend.api;

import com.basketverse.backend.dev.DemoDataSeeder;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Tableau de bord (§5.10) : indicateurs calculés par le serveur et adaptés au rôle. */
@SpringBootTest
@ActiveProfiles("test")
class DashboardApiTest extends ApiTestSupport {

    String teamId;
    String coach;

    @BeforeEach
    void team() throws Exception {
        coach = token("coach");
        String body = mvc.perform(get("/api/v1/teams").header("Authorization", bearer(coach)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        teamId = JsonPath.read(body, "$[0].id");
        assertThat((String) JsonPath.read(body, "$[0].name")).isEqualTo(DemoDataSeeder.TEAM_NAME);
    }

    @Test
    void lEncadrementVoitLaSyntheseCalculeeParLeServeur() throws Exception {
        mvc.perform(get("/api/v1/teams/" + teamId + "/dashboard").header("Authorization", bearer(coach)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.scope").value("TEAM"))
                .andExpect(jsonPath("$.roster.total").value(18))
                .andExpect(jsonPath("$.roster.starters").value(5))
                .andExpect(jsonPath("$.roster.substitutes").value(6))
                .andExpect(jsonPath("$.roster.unavailable").value(1))
                .andExpect(jsonPath("$.roster.unavailablePlayers[0].jerseyNumber").value(14))
                .andExpect(jsonPath("$.roster.minPerPosition").value(2))
                // Pivot : le n° 14 est indisponible, il ne reste qu'un pivot de métier → sous-effectif (F-EFF-03)
                .andExpect(jsonPath("$.roster.positions[4].code").value("c"))
                .andExpect(jsonPath("$.roster.positions[4].main").value(1))
                .andExpect(jsonPath("$.roster.positions[4].versatile").value(1))
                .andExpect(jsonPath("$.roster.positions[4].understaffed").value(true))
                .andExpect(jsonPath("$.roster.positions[0].code").value("pg"))
                .andExpect(jsonPath("$.roster.positions[0].understaffed").value(false))
                .andExpect(jsonPath("$.me").doesNotExist())
                .andExpect(jsonPath("$.pendingModules").isEmpty())
                .andExpect(jsonPath("$.nextSession.totalMinutes").value(org.hamcrest.Matchers.anyOf(org.hamcrest.Matchers.is(90), org.hamcrest.Matchers.is(65))))
                .andExpect(jsonPath("$.pendingAssignments").value(2))
                .andExpect(jsonPath("$.recentSystems[0].name").value("Horns — pick and roll"));
        // Même vue pour l'adjoint et le préparateur physique (lecture de l'effectif)
        mvc.perform(get("/api/v1/teams/" + teamId + "/dashboard").header("Authorization", bearer(token("prepa"))))
                .andExpect(jsonPath("$.scope").value("TEAM"));
    }

    @Test
    void unJoueurNeVoitQueSaFiche() throws Exception {
        mvc.perform(get("/api/v1/teams/" + teamId + "/dashboard").header("Authorization", bearer(token("joueur"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.scope").value("PLAYER"))
                .andExpect(jsonPath("$.roster").doesNotExist())
                .andExpect(jsonPath("$.me.jerseyNumber").value(30))
                // Ses exercices assignés uniquement (F-ENT-04)
                .andExpect(jsonPath("$.pendingAssignments").value(2))
                .andExpect(jsonPath("$.assignments[0].playerName").value(org.hamcrest.Matchers.containsString("Yao")));
    }

    @Test
    void sansEquipeRefuseSansDivulgation() throws Exception {
        String visiteur = token("visiteur");
        mvc.perform(get("/api/v1/teams/" + teamId + "/dashboard").header("Authorization", bearer(visiteur)))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/teams/" + UUID.randomUUID() + "/dashboard").header("Authorization", bearer(visiteur)))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/teams/" + teamId + "/dashboard")).andExpect(status().isUnauthorized());
    }
}
