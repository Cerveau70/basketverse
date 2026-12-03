package com.basketverse.backend.sport;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.ObjectMapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** F-GEN-01/02 : le profil Basketball est importé depuis contracts/ et servi par l'API. */
@SpringBootTest
@ActiveProfiles("test")
class SportProfileApiTest {

    @Autowired
    WebApplicationContext context;
    @Autowired
    SportProfileRepository repository;
    @Autowired
    ObjectMapper json;

    @Test
    void leProfilBasketballEstImporteUneSeuleFois() {
        assertThat(repository.existsByCodeAndVersion("basketball", 1)).isTrue();
        assertThat(repository.findAll()).filteredOn(p -> p.getCode().equals("basketball")).hasSize(1);
    }

    @Test
    void lApiServLeProfilComplet() throws Exception {
        MockMvc mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
        String login = mvc.perform(post("/api/v1/auth/login").with(r -> { r.setRemoteAddr("10.3.0.1"); return r; })
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"coach@basketverse.local\",\"password\":\"Test-Password-2027\"}"))
                .andReturn().getResponse().getContentAsString();
        String token = JsonPath.read(login, "$.accessToken");
        mvc.perform(get("/api/v1/sports").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].code").value("basketball"));
        mvc.perform(get("/api/v1/sports/basketball").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.positions.length()").value(5))
                .andExpect(jsonPath("$.skillCategories.length()").value(4))
                .andExpect(jsonPath("$.rating.max").value(10));
        mvc.perform(get("/api/v1/sports/inconnu").header("Authorization", "Bearer " + token))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("SPORT_NOT_FOUND"));
    }

    @Test
    void unProfilIncoherentEstRefuse() {
        var errors = SportProfileLoader.validate(json.readTree("""
                {"schemaVersion":1,"code":"x","version":0,"name":"","positions":[{"code":"a"},{"code":"a"}],
                 "skillCategories":[],"rating":{"min":5,"max":5},"lineupSize":0}"""));
        assertThat(errors).contains("code invalide", "version >= 1 attendue", "name obligatoire", "poste en double : a",
                "au moins une compétence", "notation : min < max attendu", "lineupSize >= 1 attendu");
    }
}
