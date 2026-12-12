package com.basketverse.backend.sport;

import com.basketverse.backend.team.Team;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Codes du profil de sport d'une équipe (phases de séance, compétences, matériel) : le serveur valide les saisies
 * contre le profil, sans rien coder en dur pour le basket (F-GEN-05).
 */
@Component
public class ProfileCodes {

    private final ObjectMapper json;

    public ProfileCodes(ObjectMapper json) {
        this.json = json;
    }

    /** Code → libellé, dans l'ordre du profil. */
    public Map<String, String> sessionPhases(Team team) { return list(team, "sessionPhases"); }

    public Map<String, String> equipment(Team team) { return list(team, "equipment"); }

    public Map<String, String> skills(Team team) {
        Map<String, String> out = new LinkedHashMap<>();
        for (JsonNode cat : profile(team).path("skillCategories")) {
            for (JsonNode s : cat.path("skills")) out.put(s.path("code").asText(), s.path("label").asText());
        }
        return out;
    }

    /** Notation du sport : minimum, maximum et seuil sous lequel une compétence est à travailler (F-SUI-03). */
    public record Rating(int min, int max, int threshold) {}

    public Rating rating(Team team) {
        JsonNode r = profile(team).path("rating");
        int min = r.path("min").asInt(1);
        int max = r.path("max").asInt(10);
        return new Rating(min, max, r.path("improvementThreshold").asInt((min + max) / 2));
    }

    /** Familles de compétences : code de famille → (code de compétence → libellé). */
    public Map<String, Map<String, String>> skillsByCategory(Team team) {
        Map<String, Map<String, String>> out = new LinkedHashMap<>();
        for (JsonNode cat : profile(team).path("skillCategories")) {
            Map<String, String> skills = new LinkedHashMap<>();
            for (JsonNode s : cat.path("skills")) skills.put(s.path("code").asText(), s.path("label").asText());
            out.put(cat.path("code").asText(), skills);
        }
        return out;
    }

    public Map<String, String> categoryLabels(Team team) {
        Map<String, String> out = new LinkedHashMap<>();
        for (JsonNode cat : profile(team).path("skillCategories")) out.put(cat.path("code").asText(), cat.path("label").asText());
        return out;
    }

    /**
     * Compétences évaluées par le préparateur physique : familles marquées {@code "physical": true} dans le profil ;
     * pour un profil sans ce marquage (versions antérieures), la famille de code « physical ».
     */
    public java.util.Set<String> physicalSkills(Team team) {
        JsonNode cats = profile(team).path("skillCategories");
        boolean flagged = false;
        for (JsonNode c : cats) flagged |= c.path("physical").asBoolean(false);
        java.util.Set<String> out = new java.util.HashSet<>();
        for (JsonNode c : cats) {
            boolean physical = flagged ? c.path("physical").asBoolean(false) : "physical".equals(c.path("code").asText());
            if (physical) c.path("skills").forEach(s -> out.add(s.path("code").asText()));
        }
        return out;
    }

    /** Postes du sport : code → libellé (F-GEN-01). */
    public Map<String, String> positions(Team team) { return list(team, "positions"); }

    /** Format d'un match : nombre et durée des périodes, libellé, nombre de joueurs sur le terrain (F-ROT-01). */
    public record MatchFormat(int periods, int periodMinutes, String periodLabel, int lineupSize) {}

    public MatchFormat matchFormat(Team team) {
        JsonNode p = profile(team);
        JsonNode periods = p.path("periods");
        return new MatchFormat(periods.path("count").asInt(4), periods.path("minutes").asInt(10), periods.path("label").asText("Période"),
                p.path("lineupSize").asInt(5));
    }

    /** Dimensions du terrain en mètres (longueur, largeur). */
    public record FieldSize(double lengthM, double widthM) {}

    public FieldSize fieldSize(Team team) {
        JsonNode f = profile(team).path("field");
        return new FieldSize(f.path("lengthM").asDouble(28), f.path("widthM").asDouble(15));
    }

    public List<String> phaseOrder(Team team) { return new ArrayList<>(sessionPhases(team).keySet()); }

    private Map<String, String> list(Team team, String field) {
        Map<String, String> out = new LinkedHashMap<>();
        for (JsonNode n : profile(team).path(field)) out.put(n.path("code").asText(), n.path("label").asText());
        return out;
    }

    private JsonNode profile(Team team) {
        return json.readTree(team.getSportProfile().getConfig());
    }
}
