package com.basketverse.backend.api;

import com.basketverse.backend.audit.AuditLogRepository;
import com.basketverse.backend.dev.DemoDataSeeder;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Autorisation par rôle et par équipe (§4, §10) — R-05 partiel (le module évaluations arrive en phase 6b). */
@SpringBootTest
@ActiveProfiles("test")
class AuthorizationApiTest extends ApiTestSupport {

    @Autowired
    AuditLogRepository auditLog;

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
    void lEntraineurPrincipalVoitToutLEffectifEtSesDroits() throws Exception {
        mvc.perform(get("/api/v1/teams/" + teamId + "/players").header("Authorization", bearer(coach)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(18))
                .andExpect(jsonPath("$[0].positions[0].main").value(true));
        mvc.perform(get("/api/v1/teams/" + teamId).header("Authorization", bearer(coach)))
                .andExpect(jsonPath("$.role").value("HEAD_COACH"))
                .andExpect(jsonPath("$.permissions").value(org.hamcrest.Matchers.hasItem("MEMBERS_MANAGE")))
                .andExpect(jsonPath("$.sport.code").value("basketball"));
    }

    @Test
    void lAdjointNeGerePasLesUtilisateurs() throws Exception {
        mvc.perform(get("/api/v1/teams/" + teamId).header("Authorization", bearer(token("adjoint"))))
                .andExpect(jsonPath("$.role").value("ASSISTANT_COACH"))
                .andExpect(jsonPath("$.permissions").value(org.hamcrest.Matchers.not(org.hamcrest.Matchers.hasItem("MEMBERS_MANAGE"))))
                .andExpect(jsonPath("$.permissions").value(org.hamcrest.Matchers.hasItem("TACTICS_WRITE")));
    }

    @Test
    void unJoueurNeVoitQueSaPropreFiche() throws Exception {
        String joueur = token("joueur");
        String roster = mvc.perform(get("/api/v1/teams/" + teamId + "/players").header("Authorization", bearer(joueur)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].jerseyNumber").value(30))
                .andReturn().getResponse().getContentAsString();
        String own = JsonPath.read(roster, "$[0].id");
        mvc.perform(get("/api/v1/players/" + own).header("Authorization", bearer(joueur))).andExpect(status().isOk());

        // Toute autre fiche est refusée par le serveur et tracée (R-05)
        List<String> all = JsonPath.read(mvc.perform(get("/api/v1/teams/" + teamId + "/players").header("Authorization", bearer(coach)))
                .andReturn().getResponse().getContentAsString(), "$[*].id");
        String other = all.stream().filter(id -> !id.equals(own)).findFirst().orElseThrow();
        long before = auditLog.findByAction("ACCESS_DENIED").size();
        mvc.perform(get("/api/v1/players/" + other).header("Authorization", bearer(joueur)))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("ACCESS_DENIED"));
        assertThat(auditLog.findByAction("ACCESS_DENIED").size()).isGreaterThan((int) before);
    }

    @Test
    void unUtilisateurSansEquipeEstRefuseSansDivulgation() throws Exception {
        String visiteur = token("visiteur");
        mvc.perform(get("/api/v1/teams").header("Authorization", bearer(visiteur)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(0));
        mvc.perform(get("/api/v1/teams/" + teamId + "/players").header("Authorization", bearer(visiteur)))
                .andExpect(status().isForbidden());
        // Équipe inexistante : même réponse qu'une équipe existante (pas d'énumération)
        mvc.perform(get("/api/v1/teams/" + UUID.randomUUID() + "/players").header("Authorization", bearer(visiteur)))
                .andExpect(status().isForbidden());
    }

    @Test
    void lAdministrateurVoitToutesLesEquipes() throws Exception {
        String admin = token("admin");
        mvc.perform(get("/api/v1/teams").header("Authorization", bearer(admin)))
                .andExpect(jsonPath("$.length()").value(1));
        mvc.perform(get("/api/v1/me").header("Authorization", bearer(admin)))
                .andExpect(jsonPath("$.admin").value(true));
        mvc.perform(get("/api/v1/teams/" + UUID.randomUUID()).header("Authorization", bearer(admin)))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("TEAM_NOT_FOUND"));
    }
}
