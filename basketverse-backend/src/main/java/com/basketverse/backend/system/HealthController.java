package com.basketverse.backend.system;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** GET /api/v1/health — opération « health » du contrat OpenAPI. */
@RestController
@RequestMapping("/api/v1")
public class HealthController {

    public record Health(String status, String version) {}

    private final String version;

    public HealthController(@Value("${basketverse.version}") String version) {
        this.version = version;
    }

    @GetMapping("/health")
    public Health health() {
        return new Health("UP", version);
    }
}
