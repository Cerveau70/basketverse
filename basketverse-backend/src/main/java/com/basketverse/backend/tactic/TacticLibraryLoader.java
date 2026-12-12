package com.basketverse.backend.tactic;

import com.basketverse.backend.sport.SportProfileRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.annotation.Order;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;

/**
 * Importe au démarrage les bibliothèques de systèmes livrées avec chaque sport (F-SYS-02 à 04) :
 * classpath sport-libraries/&lt;sport&gt;.json, source contracts/sport-profile/libraries. Chaque système est
 * identifié par sa clé ; il est créé s'il manque et mis à jour si la version du fichier est plus récente.
 * Les copies faites par les équipes (duplication) ne sont jamais touchées.
 */
@Component
@Order(2)
public class TacticLibraryLoader implements ApplicationRunner {

    private static final Logger LOG = LoggerFactory.getLogger(TacticLibraryLoader.class);
    private static final TypeReference<List<TacticScene.Step>> STEPS = new TypeReference<>() {};

    private final TacticSystemRepository systems;
    private final SportProfileRepository sports;
    private final TacticService service;
    private final ObjectMapper json;

    public TacticLibraryLoader(TacticSystemRepository systems, SportProfileRepository sports, TacticService service, ObjectMapper json) {
        this.systems = systems;
        this.sports = sports;
        this.service = service;
        this.json = json;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) throws IOException {
        for (Resource r : new PathMatchingResourcePatternResolver().getResources("classpath*:sport-libraries/*.json")) {
            JsonNode lib = json.readTree(r.getContentAsString(StandardCharsets.UTF_8));
            String sport = lib.path("sport").asText();
            int version = lib.path("version").asInt(1);
            if (sports.findFirstByCodeOrderByVersionDesc(sport).isEmpty()) {
                LOG.warn("Bibliothèque {} ignorée : sport inconnu", r.getFilename());
                continue;
            }
            int created = 0;
            int updated = 0;
            for (JsonNode s : lib.path("systems")) {
                String key = s.path("key").asText();
                TacticSystem existing = systems.findLibraryByKey(sport, key).orElse(null);
                if (existing != null && existing.getLibraryVersion() != null && existing.getLibraryVersion() >= version) continue;
                TacticSystem.Sheet sheet = new TacticSystem.Sheet(s.path("name").asText(), TacticSystem.Category.valueOf(s.path("category").asText()),
                        text(s, "family"), TacticSystem.CourtMode.valueOf(s.path("courtMode").asText()), text(s, "objective"),
                        text(s, "usageNotes"), text(s, "advantages"), text(s, "disadvantages"), text(s, "vigilance"));
                List<TacticScene.Step> steps = json.readValue(s.path("steps").toString(), STEPS);
                service.upsertLibrary(existing, sport, key, version, sheet, steps);
                if (existing == null) created++;
                else updated++;
            }
            if (created + updated > 0) LOG.info("Bibliothèque {} v{} : {} systèmes ajoutés, {} mis à jour", sport, version, created, updated);
        }
    }

    private static String text(JsonNode n, String field) {
        String v = n.path(field).asText(null);
        return v == null || v.isBlank() ? null : v;
    }
}
