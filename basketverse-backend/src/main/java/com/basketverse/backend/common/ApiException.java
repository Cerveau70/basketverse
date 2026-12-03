package com.basketverse.backend.common;

import org.springframework.http.HttpStatus;

/** Erreur métier normalisée : statut HTTP + code applicatif stable (§10). */
public class ApiException extends RuntimeException {

    private final HttpStatus status;
    private final String code;

    public ApiException(HttpStatus status, String code, String message) {
        super(message);
        this.status = status;
        this.code = code;
    }

    public HttpStatus status() { return status; }
    public String code() { return code; }

    public static ApiException forbidden(String code) {
        return new ApiException(HttpStatus.FORBIDDEN, code, "Accès refusé");
    }

    public static ApiException notFound(String code) {
        return new ApiException(HttpStatus.NOT_FOUND, code, "Ressource introuvable");
    }
}
