package com.basketverse.backend.sport;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.annotation.Order;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Importe au démarrage les profils de sport livrés (classpath:sport-profiles/*.json, copiés depuis
 * contracts/sport-profile/profiles). Une version déjà présente n'est jamais réécrite : un profil
 * modifié doit changer de numéro de version (F-GEN-01).
 */
@Component
@Order(1)
public class SportProfileLoader implements ApplicationRunner {

    private static final Logger LOG = LoggerFactory.getLogger(SportProfileLoader.class);
    private static final Pattern CODE = Pattern.compile("^[a-z0-9-]{2,32}$");
    private static final Pattern ITEM_CODE = Pattern.compile("^[a-z0-9_]{1,40}$");

    private final SportProfileRepository repository;
    private final ObjectMapper json;

    public SportProfileLoader(SportProfileRepository repository, ObjectMapper json) {
        this.repository = repository;
        this.json = json;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) throws IOException {
        Resource[] resources = new PathMatchingResourcePatternResolver().getResources("classpath*:sport-profiles/*.json");
        for (Resource r : resources) {
            String raw = r.getContentAsString(StandardCharsets.UTF_8);
            JsonNode p = json.readTree(raw);
            List<String> errors = validate(p);
            if (!errors.isEmpty()) {
                throw new IllegalStateException("Profil de sport invalide " + r.getFilename() + " : " + errors);
            }
            String code = p.get("code").asText();
            int version = p.get("version").asInt();
            if (!repository.existsByCodeAndVersion(code, version)) {
                repository.save(new SportProfile(code, version, p.get("name").asText(), raw));
                LOG.info("Profil de sport importé : {} v{}", code, version);
            }
        }
    }

    /**
     * Contrôles de cohérence indispensables côté serveur. La conformité complète au schéma JSON est
     * vérifiée par le test de contrat (basketverse-web/src/contracts/sportProfile.test.ts) en CI.
     */
    public static List<String> validate(JsonNode p) {
        List<String> errors = new ArrayList<>();
        if (p == null || !p.isObject()) return List.of("objet JSON attendu");
        if (p.path("schemaVersion").asInt(-1) != 1) errors.add("schemaVersion doit valoir 1");
        if (!CODE.matcher(p.path("code").asText("")).matches()) errors.add("code invalide");
        if (p.path("version").asInt(0) < 1) errors.add("version >= 1 attendue");
        if (p.path("name").asText("").isBlank()) errors.add("name obligatoire");
        uniqueCodes(p.path("positions"), "poste", errors);
        if (p.path("positions").isEmpty()) errors.add("au moins un poste");
        Set<String> skills = new HashSet<>();
        for (JsonNode c : p.path("skillCategories")) {
            if (!ITEM_CODE.matcher(c.path("code").asText("")).matches()) errors.add("code de famille invalide");
            for (JsonNode s : c.path("skills")) {
                if (!skills.add(s.path("code").asText())) errors.add("compétence en double : " + s.path("code").asText());
            }
        }
        if (skills.isEmpty()) errors.add("au moins une compétence");
        int min = p.path("rating").path("min").asInt(0);
        int max = p.path("rating").path("max").asInt(0);
        if (min >= max) errors.add("notation : min < max attendu");
        if (p.path("lineupSize").asInt(0) < 1) errors.add("lineupSize >= 1 attendu");
        return errors;
    }

    private static void uniqueCodes(JsonNode items, String what, List<String> errors) {
        Set<String> seen = new HashSet<>();
        for (JsonNode n : items) {
            String code = n.path("code").asText("");
            if (!ITEM_CODE.matcher(code).matches()) errors.add(what + " : code invalide « " + code + " »");
            if (!seen.add(code)) errors.add(what + " en double : " + code);
        }
    }
}
