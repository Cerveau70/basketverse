package com.basketverse.desktop.bridge;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.NullNode;

import java.util.List;
import java.util.Set;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.function.BiConsumer;
import java.util.prefs.Preferences;

/**
 * Préférences de l'application (thème, animations, sons…), lues et écrites par React via le pont
 * (prefs.get/set) et par les menus natifs. Chaque changement est notifié aux abonnés, ce qui
 * synchronise le thème JavaFX et l'interface React dans les deux sens (NF-10).
 */
public final class AppPreferences {

    /** Liste blanche — identique à PrefKey dans contracts/bridge/bridge.schema.json. */
    public static final Set<String> KEYS = Set.of("theme", "reducedMotion", "sounds", "locale", "lastTeamId");

    private final Preferences store;
    private final ObjectMapper json = new ObjectMapper();
    private final List<BiConsumer<String, JsonNode>> listeners = new CopyOnWriteArrayList<>();

    public AppPreferences(Preferences store) {
        this.store = store;
    }

    public static AppPreferences user() {
        return new AppPreferences(Preferences.userRoot().node("basketverse"));
    }

    public JsonNode get(String key) {
        check(key);
        String raw = store.get(key, null);
        if (raw == null) return NullNode.getInstance();
        try {
            return json.readTree(raw);
        } catch (Exception e) {
            return NullNode.getInstance();
        }
    }

    public String getString(String key, String fallback) {
        JsonNode v = get(key);
        return v.isTextual() ? v.asText() : fallback;
    }

    public boolean getBoolean(String key, boolean fallback) {
        JsonNode v = get(key);
        return v.isBoolean() ? v.asBoolean() : fallback;
    }

    /** Enregistre et notifie, sauf si la valeur est inchangée (évite les boucles React ↔ JavaFX). */
    public void set(String key, JsonNode value) {
        check(key);
        String serialized = value == null ? "null" : value.toString();
        if (serialized.length() > Preferences.MAX_VALUE_LENGTH) {
            throw new BridgeDispatcher.BridgeException("INVALID_PAYLOAD", "Valeur trop longue");
        }
        if (serialized.equals(store.get(key, null))) return;
        store.put(key, serialized);
        JsonNode stored = value == null ? NullNode.getInstance() : value;
        listeners.forEach(l -> l.accept(key, stored));
    }

    public void onChange(BiConsumer<String, JsonNode> listener) {
        listeners.add(listener);
    }

    private static void check(String key) {
        if (!KEYS.contains(key)) throw new BridgeDispatcher.BridgeException("INVALID_PAYLOAD", "Préférence inconnue");
    }
}
