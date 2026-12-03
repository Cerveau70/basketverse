package com.basketverse.backend;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/**
 * Couche 2 — logique métier (§7.1). Aucune règle métier ne doit exister ailleurs
 * (React et JavaFX restent des clients).
 */
@SpringBootApplication
public class BasketverseBackendApplication {

    public static void main(String[] args) {
        SpringApplication.run(BasketverseBackendApplication.class, args);
    }
}
