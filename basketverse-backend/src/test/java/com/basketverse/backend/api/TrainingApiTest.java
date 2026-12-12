package com.basketverse.backend.api;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Entraînements (F-ENT-01 à 04) : exercices, séances par phases, programmes, assignations et droits. */
@SpringBootTest
@ActiveProfiles("test")
@Transactional
class TrainingApiTest extends ApiTestSupport {

    String teamId;
    String coach;

    @BeforeEach
    void team() throws Exception {
        coach = token("coach");
        teamId = JsonPath.read(mvc.perform(get("/api/v1/teams").header("Authorization", bearer(coach)))
                .andReturn().getResponse().getContentAsString(), "$[0].id");
    }

    private String json(String method, String url, String token, String body, int expected) throws Exception {
        var req = switch (method) {
            case "POST" -> post(url);
            case "PUT" -> put(url);
            default -> get(url);
        };
        return mvc.perform(req.header("Authorization", bearer(token)).contentType(MediaType.APPLICATION_JSON).content(body == null ? "" : body))
                .andExpect(status().is(expected)).andReturn().getResponse().getContentAsString();
    }

    private String exerciseId(String name) throws Exception {
        List<String> ids = JsonPath.read(json("GET", "/api/v1/teams/" + teamId + "/exercises", coach, null, 200), "$[?(@.name == '" + name + "')].id");
        return ids.getFirst();
    }

    @Test
    void bibliothequeEtSeancesDeDemonstration() throws Exception {
        mvc.perform(get("/api/v1/teams/" + teamId + "/exercises").header("Authorization", bearer(coach)))
                .andExpect(jsonPath("$.length()").value(6))
                .andExpect(jsonPath("$[*].name", hasItem("Horns : lecture du pick and roll")));
        String sessions = json("GET", "/api/v1/teams/" + teamId + "/sessions", coach, null, 200);
        List<Integer> totals = JsonPath.read(sessions, "$[*].totalMinutes");
        org.junit.jupiter.api.Assertions.assertTrue(totals.containsAll(List.of(90, 65)));
        // Le schéma tactique est lié à l'exercice (F-ENT-02)
        mvc.perform(get("/api/v1/exercises/" + exerciseId("Horns : lecture du pick and roll")).header("Authorization", bearer(coach)))
                .andExpect(jsonPath("$.tacticSystemId").isNotEmpty())
                .andExpect(jsonPath("$.skills", hasItem("game_reading")));
    }

    @Test
    void exercicesValidesContreLeProfil() throws Exception {
        String url = "/api/v1/teams/" + teamId + "/exercises";
        String base = "{\"name\":\"Tir après dribble\",\"durationMin\":15,\"difficulty\":3,\"playersMin\":2,\"playersMax\":6,"
                + "\"skills\":[\"mid_range\",\"dribble\"],\"equipment\":[\"ball\",\"cone\"]}";
        String created = json("POST", url, coach, base, 201);
        String id = JsonPath.read(created, "$.id");
        json("POST", url, coach, base.replace("\"dribble\"", "\"jonglage\""), 422);
        json("POST", url, coach, base.replace("\"ball\"", "\"raquette_tennis\""), 422);
        json("POST", url, coach, base.replace("\"playersMax\":6", "\"playersMax\":1"), 422);
        json("POST", url, coach, base.replace("\"difficulty\":3", "\"difficulty\":9"), 400);
        mvc.perform(put("/api/v1/exercises/" + id).header("Authorization", bearer(coach)).contentType(MediaType.APPLICATION_JSON)
                        .content(base.replace("Tir après dribble", "Tir après crossover")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.name").value("Tir après crossover"));
        // Un exercice utilisé dans une séance ne se supprime pas
        mvc.perform(delete("/api/v1/exercises/" + exerciseId("Échauffement dynamique avec ballon")).header("Authorization", bearer(coach)))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("EXERCISE_IN_USE"));
        mvc.perform(delete("/api/v1/exercises/" + id).header("Authorization", bearer(coach))).andExpect(status().isNoContent());
    }

    @Test
    void seanceEnPhasesDureeCalculeeEtVersion() throws Exception {
        String warmup = exerciseId("Échauffement dynamique avec ballon");
        String date = LocalDate.now().plusDays(20).toString();
        // Blocs saisis dans le désordre : le serveur les range dans l'ordre des phases du profil
        String body = "{\"date\":\"" + date + "\",\"startTime\":\"17:00\",\"title\":\"Séance test\",\"blocks\":["
                + "{\"phaseCode\":\"cooldown\",\"title\":\"Étirements\",\"durationMin\":10},"
                + "{\"phaseCode\":\"game_situations\",\"title\":\"3 contre 3\",\"durationMin\":25},"
                + "{\"phaseCode\":\"warmup\",\"exerciseId\":\"" + warmup + "\",\"durationMin\":15}]}";
        String created = json("POST", "/api/v1/teams/" + teamId + "/sessions", coach, body, 201);
        String id = JsonPath.read(created, "$.id");
        mvc.perform(get("/api/v1/sessions/" + id).header("Authorization", bearer(coach)))
                .andExpect(jsonPath("$.totalMinutes").value(50))
                .andExpect(jsonPath("$.blocks[0].phaseCode").value("warmup"))
                .andExpect(jsonPath("$.blocks[0].exerciseName").value("Échauffement dynamique avec ballon"))
                .andExpect(jsonPath("$.blocks[2].phaseCode").value("cooldown"))
                .andExpect(jsonPath("$.phases[0].label").value("Échauffement"))
                .andExpect(jsonPath("$.phases[1].minutes").value(25));
        int version = JsonPath.read(created, "$.version");

        String update = body.replace("\"title\":\"Séance test\"", "\"title\":\"Séance test\",\"version\":" + version).replace("\"durationMin\":25", "\"durationMin\":35");
        mvc.perform(put("/api/v1/sessions/" + id).header("Authorization", bearer(coach)).contentType(MediaType.APPLICATION_JSON).content(update))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalMinutes").value(60));
        mvc.perform(put("/api/v1/sessions/" + id).header("Authorization", bearer(coach)).contentType(MediaType.APPLICATION_JSON).content(update))
                .andExpect(status().isConflict());

        // Règles : phase inconnue du profil, bloc vide, séance démesurée
        json("POST", "/api/v1/teams/" + teamId + "/sessions", coach, body.replace("\"cooldown\"", "\"sieste\""), 422);
        json("POST", "/api/v1/teams/" + teamId + "/sessions", coach, body.replace("\"title\":\"3 contre 3\",", ""), 422);
        json("POST", "/api/v1/teams/" + teamId + "/sessions", coach,
                body.replace("\"durationMin\":25", "\"durationMin\":240").replace("\"durationMin\":10", "\"durationMin\":240").replace("\"durationMin\":15", "\"durationMin\":240"), 422);

        // Duplication à une autre date
        String next = LocalDate.now().plusDays(27).toString();
        mvc.perform(post("/api/v1/sessions/" + id + "/duplicate").header("Authorization", bearer(coach)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"date\":\"" + next + "\"}"))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.date").value(next)).andExpect(jsonPath("$.totalMinutes").value(60));

        // Programme hebdomadaire : la semaine commence le lundi, séances et durée totale calculées
        String program = json("POST", "/api/v1/teams/" + teamId + "/programs", coach,
                "{\"name\":\"Semaine test\",\"weekStart\":\"" + date + "\",\"goals\":\"Tester\"}", 201);
        String monday = LocalDate.parse(date).with(java.time.DayOfWeek.MONDAY).toString();
        org.junit.jupiter.api.Assertions.assertEquals(monday, JsonPath.read(program, "$.weekStart"));
        org.junit.jupiter.api.Assertions.assertEquals(60, (int) JsonPath.read(program, "$.totalMinutes"));
    }

    @Test
    void assignationEtSuiviDeRealisation() throws Exception {
        String ft = exerciseId("Lancers francs sous fatigue");
        String roster = json("GET", "/api/v1/teams/" + teamId + "/players", coach, null, 200);
        List<String> seven = JsonPath.read(roster, "$[?(@.jerseyNumber == 30)].id");
        List<String> ten = JsonPath.read(roster, "$[?(@.jerseyNumber == 10)].id");
        String created = json("POST", "/api/v1/teams/" + teamId + "/assignments", coach,
                "{\"exerciseId\":\"" + ft + "\",\"playerIds\":[\"" + seven.getFirst() + "\",\"" + ten.getFirst() + "\"],\"dueDate\":\""
                        + LocalDate.now().plusDays(2) + "\",\"note\":\"Avant le match\"}", 201);
        List<String> ids = JsonPath.read(created, "$[*].id");
        org.junit.jupiter.api.Assertions.assertEquals(2, ids.size());

        // Le joueur ne voit que ses assignations : 2 de démonstration + la nouvelle
        String joueur = token("joueur");
        String mine = json("GET", "/api/v1/teams/" + teamId + "/assignments", joueur, null, 200);
        List<String> players = JsonPath.read(mine, "$[*].playerId");
        org.junit.jupiter.api.Assertions.assertEquals(3, players.size());
        org.junit.jupiter.api.Assertions.assertTrue(players.stream().allMatch(seven.getFirst()::equals));

        // Il marque la sienne réalisée, avec un retour ; pas celle d'un coéquipier
        String own = ids.get(0);
        mvc.perform(put("/api/v1/assignments/" + own + "/status").header("Authorization", bearer(joueur)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"done\":true,\"feedback\":\"8 sur 10\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("DONE")).andExpect(jsonPath("$.completedAt").isNotEmpty());
        mvc.perform(put("/api/v1/assignments/" + ids.get(1) + "/status").header("Authorization", bearer(joueur)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"done\":true}")).andExpect(status().isForbidden());

        // L'encadrement suit la réalisation
        mvc.perform(get("/api/v1/teams/" + teamId + "/assignments").header("Authorization", bearer(coach)))
                .andExpect(jsonPath("$[?(@.id == '" + own + "')].playerFeedback", hasItem("8 sur 10")));
    }

    @Test
    void droits() throws Exception {
        String joueur = token("joueur");
        json("POST", "/api/v1/teams/" + teamId + "/exercises", joueur, "{\"name\":\"X\",\"durationMin\":5,\"difficulty\":1}", 403);
        json("POST", "/api/v1/teams/" + teamId + "/sessions", joueur, "{\"date\":\"2027-01-05\",\"title\":\"X\",\"blocks\":[]}", 403);
        // Le joueur consulte le calendrier de l'équipe
        json("GET", "/api/v1/teams/" + teamId + "/sessions", joueur, null, 200);
        // La préparatrice physique prépare des séances
        String created = json("POST", "/api/v1/teams/" + teamId + "/sessions", token("prepa"),
                "{\"date\":\"2027-01-05\",\"title\":\"Préparation physique\",\"blocks\":[{\"phaseCode\":\"physical_prep\",\"title\":\"Circuit\",\"durationMin\":40}]}", 201);
        mvc.perform(get("/api/v1/sessions/" + JsonPath.read(created, "$.id")).header("Authorization", bearer(joueur)))
                .andExpect(jsonPath("$.editable").value(false))
                .andExpect(jsonPath("$.phases[0].label").value(containsString("physique")));
        json("GET", "/api/v1/teams/" + teamId + "/exercises", token("visiteur"), null, 403);
    }
}
