package com.basketverse.desktop.bridge;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.BooleanNode;
import com.fasterxml.jackson.databind.node.TextNode;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.prefs.Preferences;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class AppPreferencesTest {

    private final Preferences node = Preferences.userRoot().node("basketverse-test-" + UUID.randomUUID());
    private final AppPreferences prefs = new AppPreferences(node);

    @AfterEach
    void cleanUp() throws Exception {
        node.removeNode();
    }

    @Test
    void lecture_ecriture_et_notification_sans_echo() {
        List<Map.Entry<String, JsonNode>> seen = new ArrayList<>();
        prefs.onChange((k, v) -> seen.add(Map.entry(k, v)));
        assertTrue(prefs.get("theme").isNull());
        prefs.set("theme", TextNode.valueOf("light"));
        prefs.set("theme", TextNode.valueOf("light")); // inchangé : pas de seconde notification (pas de boucle React ↔ JavaFX)
        prefs.set("reducedMotion", BooleanNode.TRUE);
        assertEquals("light", prefs.getString("theme", "dark"));
        assertTrue(prefs.getBoolean("reducedMotion", false));
        assertEquals(2, seen.size());
    }

    @Test
    void cle_hors_liste_blanche_refusee() {
        assertThrows(BridgeDispatcher.BridgeException.class, () -> prefs.set("cheminSecret", TextNode.valueOf("x")));
        assertThrows(BridgeDispatcher.BridgeException.class, () -> prefs.get("../../autre"));
        assertFalse(prefs.getBoolean("sounds", false));
    }
}
