package com.basketverse.backend.common;

import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;

import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.UUID;

/** Fabrique des réponses RFC 9457 (application/problem+json) avec code applicatif et identifiant de trace. */
public final class Problems {

    private Problems() {
    }

    public static ProblemDetail of(HttpStatus status, String code, String detail) {
        ProblemDetail p = ProblemDetail.forStatusAndDetail(status, detail);
        p.setType(URI.create("https://basketverse.local/errors/" + code.toLowerCase().replace('_', '-')));
        p.setTitle(status.getReasonPhrase());
        p.setProperty("code", code);
        p.setProperty("traceId", UUID.randomUUID().toString());
        return p;
    }

    /** Écriture directe, pour les filtres de sécurité qui répondent avant Spring MVC. */
    public static void write(HttpServletResponse response, HttpStatus status, String code, String detail) throws IOException {
        response.setStatus(status.value());
        response.setContentType("application/problem+json");
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        String body = "{\"type\":\"https://basketverse.local/errors/" + code.toLowerCase().replace('_', '-') + "\","
                + "\"title\":\"" + status.getReasonPhrase() + "\",\"status\":" + status.value() + ","
                + "\"detail\":\"" + detail.replace("\\", "\\\\").replace("\"", "\\\"") + "\","
                + "\"code\":\"" + code + "\",\"traceId\":\"" + UUID.randomUUID() + "\"}";
        response.getWriter().write(body);
    }
}
