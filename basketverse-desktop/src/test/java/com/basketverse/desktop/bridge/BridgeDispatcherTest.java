package com.basketverse.desktop.bridge;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.util.Map;
import java.util.concurrent.CompletableFuture;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Préfigure R-07 : une commande non déclarée est rejetée et journalisée. */
class BridgeDispatcherTest {

    private static final String ORIGIN = "http://127.0.0.1:4242";
    private final ObjectMapper json = new ObjectMapper();
    private final BridgeAuditLog audit = new BridgeAuditLog();
    private final BridgeDispatcher dispatcher = new BridgeDispatcher(
            Map.of("app.info", p -> CompletableFuture.completedFuture(json.createObjectNode()
                            .put("version", "test").put("os", "linux").put("runtime", "jcef").put("bridgeVersion", 1)),
                   "prefs.get", p -> new CompletableFuture<>()), // ne répond jamais → délai
            url -> url.startsWith(ORIGIN + "/"), audit);

    private JsonNode send(String raw, String url) throws Exception {
        BridgeDispatcher.Reply r = dispatcher.dispatch(raw, url).get();
        JsonNode n = json.readTree(r.json());
        assertEquals(r.ok(), !n.has("error"));
        return n;
    }

    private static String cmd(String type, String payload) {
        return "{\"v\":1,\"id\":\"abcdef12-3456\",\"kind\":\"command\",\"type\":\"" + type + "\",\"payload\":" + payload + "}";
    }

    @Test
    void commandeAutoriseeAvecCorrelation() throws Exception {
        JsonNode r = send(cmd("app.info", "{}"), ORIGIN + "/#video");
        assertEquals("abcdef12-3456", r.get("id").asText());
        assertEquals("reply", r.get("kind").asText());
        assertEquals("test", r.at("/payload/version").asText());
    }

    @Test
    void commandeNonDeclareeRejeteeEtJournalisee() throws Exception {
        JsonNode r = send(cmd("fs.readAny", "{\"path\":\"/etc/passwd\"}"), ORIGIN + "/");
        assertEquals("UNKNOWN_COMMAND", r.at("/error/code").asText());
        assertEquals("abcdef12-3456", r.get("id").asText());
        assertTrue(audit.recentRejections().stream().anyMatch(x -> x.type().equals("fs.readAny") && x.code().equals("UNKNOWN_COMMAND")));
    }

    @Test
    void commandeDeLaListeBlancheSansGestionnaireRejetee() throws Exception {
        assertEquals("UNKNOWN_COMMAND", send(cmd("export.save", "{}"), ORIGIN + "/").at("/error/code").asText());
    }

    @Test
    void origineEtrangereRefusee() throws Exception {
        JsonNode r = send(cmd("app.info", "{}"), "https://evil.example/");
        assertEquals("UNKNOWN_COMMAND", r.at("/error/code").asText());
    }

    @Test
    void versionInconnueRefusee() throws Exception {
        JsonNode r = send(cmd("app.info", "{}").replace("\"v\":1", "\"v\":2"), ORIGIN + "/");
        assertEquals("UNSUPPORTED_VERSION", r.at("/error/code").asText());
    }

    @Test
    void enveloppeInvalideRefusee() throws Exception {
        assertEquals("INVALID_PAYLOAD", send("pas du json", ORIGIN + "/").at("/error/code").asText());
        assertEquals("INVALID_PAYLOAD", send(cmd("app.info", "[]"), ORIGIN + "/").at("/error/code").asText());
        assertEquals("INVALID_PAYLOAD", send(cmd("app.info", "{}").replace("abcdef12-3456", "x"), ORIGIN + "/").at("/error/code").asText());
    }

    @Test
    void delaiExpire() throws Exception {
        String raw = "{\"v\":1,\"id\":\"timeout-0001\",\"kind\":\"command\",\"type\":\"prefs.get\",\"timeoutMs\":150,\"payload\":{\"key\":\"theme\"}}";
        assertEquals("TIMEOUT", send(raw, ORIGIN + "/").at("/error/code").asText());
    }

    @Test
    void typeMalveillantAssainiDansLeJournal() throws Exception {
        send(cmd("x\\ninjected", "{}"), ORIGIN + "/");
        assertFalse(audit.recentRejections().stream().anyMatch(x -> x.type().contains("\n")));
    }

    @Test
    void reponseHorsContratBloquee() throws Exception {
        // Un gestionnaire défectueux qui laisserait fuir un chemin disque : la réponse ne sort pas.
        BridgeAuditLog log = new BridgeAuditLog();
        BridgeDispatcher d = new BridgeDispatcher(Map.of("app.info", p -> CompletableFuture.completedFuture(
                json.createObjectNode().put("version", "x").put("path", "C:\\Users\\secret"))), u -> true, log);
        BridgeDispatcher.Reply r = d.dispatch(cmd("app.info", "{}"), ORIGIN + "/").get();
        assertFalse(r.ok());
        assertEquals("INTERNAL", json.readTree(r.json()).at("/error/code").asText());
        assertFalse(r.json().contains("secret"));
    }

    @Test
    void gestionnaireHorsListeBlancheInterditALaConstruction() {
        assertThrows(IllegalArgumentException.class, () -> new BridgeDispatcher(
                Map.of("shell.exec", p -> CompletableFuture.completedFuture(null)), u -> true, audit));
    }
}
