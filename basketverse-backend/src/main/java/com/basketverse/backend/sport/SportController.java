package com.basketverse.backend.sport;

import com.basketverse.backend.common.ApiException;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** GET /api/v1/sports — profils de sport disponibles (F-GEN-01). */
@RestController
@RequestMapping("/api/v1/sports")
public class SportController {

    public record SportSummary(String code, int version, String name) {}

    private final SportProfileRepository repository;
    private final ObjectMapper json;

    public SportController(SportProfileRepository repository, ObjectMapper json) {
        this.repository = repository;
        this.json = json;
    }

    /** Dernière version de chaque sport. */
    @GetMapping
    @Transactional(readOnly = true)
    public List<SportSummary> list() {
        Map<String, SportSummary> latest = new LinkedHashMap<>();
        for (SportProfile p : repository.findAllByOrderByCodeAscVersionDesc()) {
            latest.putIfAbsent(p.getCode(), new SportSummary(p.getCode(), p.getVersion(), p.getName()));
        }
        return List.copyOf(latest.values());
    }

    /** Profil complet, dernière version. */
    @GetMapping("/{code}")
    @Transactional(readOnly = true)
    public JsonNode get(@PathVariable String code) {
        SportProfile p = repository.findFirstByCodeOrderByVersionDesc(code)
                .orElseThrow(() -> ApiException.notFound("SPORT_NOT_FOUND"));
        return json.readTree(p.getConfig());
    }
}
