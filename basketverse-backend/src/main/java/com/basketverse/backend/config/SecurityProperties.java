package com.basketverse.backend.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;
import java.util.List;

@ConfigurationProperties(prefix = "basketverse.security")
public record SecurityProperties(Jwt jwt, RefreshCookie refreshCookie, LoginRateLimit loginRateLimit, List<String> corsAllowedOrigins) {

    public record Jwt(String secret, String issuer, Duration accessTtl, Duration refreshTtl) {}

    public record RefreshCookie(String name, boolean secure) {}

    public record LoginRateLimit(int maxAttempts, Duration window) {}
}
