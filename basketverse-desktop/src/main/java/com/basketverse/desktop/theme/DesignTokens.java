package com.basketverse.desktop.theme;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Jetons de design partagés avec le frontend (contracts/design-tokens/tokens.json, NF-10).
 * Copiés dans le classpath par Maven : React et JavaFX lisent exactement les mêmes valeurs.
 */
public record DesignTokens(Map<String, String> brand, Map<String, String> dark, Map<String, String> light,
                           int radius, List<String> sansFonts, List<String> monoFonts) {

    public static final String RESOURCE = "/design-tokens/tokens.json";

    public static DesignTokens load() {
        try (InputStream in = DesignTokens.class.getResourceAsStream(RESOURCE)) {
            if (in == null) throw new IllegalStateException("Jetons de design introuvables : " + RESOURCE);
            return parse(new ObjectMapper().readTree(in));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    static DesignTokens parse(JsonNode n) {
        return new DesignTokens(map(n.path("brand")), map(n.path("themes").path("dark")), map(n.path("themes").path("light")),
                n.path("radius").asInt(10), list(n.path("fonts").path("sans")), list(n.path("fonts").path("mono")));
    }

    public Map<String, String> palette(boolean dark) {
        return dark ? this.dark : this.light;
    }

    private static Map<String, String> map(JsonNode node) {
        Map<String, String> m = new LinkedHashMap<>();
        node.fields().forEachRemaining(e -> m.put(e.getKey(), e.getValue().asText()));
        return Map.copyOf(m);
    }

    private static List<String> list(JsonNode node) {
        List<String> l = new ArrayList<>();
        node.forEach(v -> l.add(v.asText()));
        return List.copyOf(l);
    }
}
