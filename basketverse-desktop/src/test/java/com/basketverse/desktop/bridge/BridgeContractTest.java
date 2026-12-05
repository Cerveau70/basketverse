package com.basketverse.desktop.bridge;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Contrat partagé du pont (§8.2) : les jeux d'essai de contracts/bridge/fixtures.json sont exécutés
 * ici et, à l'identique, par le frontend (src/bridge/contract.test.ts).
 */
class BridgeContractTest {

    private static final String ORIGIN = "http://127.0.0.1:4242";
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final BridgeSchemaValidator SCHEMA = BridgeSchemaValidator.fromClasspath();

    private static JsonNode fixtures() throws Exception {
        Path p = Path.of("..", "contracts", "bridge", "fixtures.json");
        return JSON.readTree(Files.readString(p)).get("cases");
    }

    private static Stream<JsonNode> cases() throws Exception {
        List<JsonNode> out = new ArrayList<>();
        fixtures().forEach(out::add);
        return out.stream();
    }

    @TestFactory
    Stream<DynamicTest> schemaAccepteEtRefuseCommeLeFrontend() throws Exception {
        return cases().map(c -> DynamicTest.dynamicTest(c.get("name").asText(), () -> {
            List<String> errors = SCHEMA.validate(c.get("message"), "#");
            assertEquals(c.get("valid").asBoolean(), errors.isEmpty(), "erreurs : " + errors);
        }));
    }

    @TestFactory
    Stream<DynamicTest> repartiteurRenvoieLeCodeAttendu() throws Exception {
        // Tous les gestionnaires répondent CANCELLED : une commande conforme atteint donc son gestionnaire,
        // une commande non conforme est arrêtée avant avec le code du jeu d'essai.
        Map<String, BridgeDispatcher.Handler> handlers = new HashMap<>();
        for (String t : BridgeDispatcher.WHITELIST) {
            handlers.put(t, p -> CompletableFuture.failedFuture(new BridgeDispatcher.BridgeException("CANCELLED", "test")));
        }
        BridgeDispatcher d = new BridgeDispatcher(handlers, u -> u.startsWith(ORIGIN), new BridgeAuditLog(), SCHEMA);
        return cases().filter(c -> "command".equals(c.at("/message/kind").asText()))
                .map(c -> DynamicTest.dynamicTest(c.get("name").asText(), () -> {
                    JsonNode r = JSON.readTree(d.dispatch(c.get("message").toString(), ORIGIN + "/").get().json());
                    String expected = c.get("valid").asBoolean() ? "CANCELLED" : c.get("expectedError").asText();
                    assertEquals(expected, r.at("/error/code").asText());
                    assertTrue(SCHEMA.validate(r, "#/$defs/ReplyMessage").isEmpty(), "la réponse d'erreur respecte le contrat");
                }));
    }

    @Test
    void listeBlancheIdentiqueAuSchema() {
        List<String> fromSchema = new ArrayList<>();
        JsonNode e = schemaJson().at("/$defs/BridgeCommand/enum");
        e.forEach(n -> fromSchema.add(n.asText()));
        assertEquals(new java.util.TreeSet<>(fromSchema), new java.util.TreeSet<>(BridgeDispatcher.WHITELIST));
    }

    @Test
    void motCleNonPrisEnChargeRefuseAuChargement() throws Exception {
        JsonNode s = JSON.readTree("{\"$defs\":{\"A\":{\"type\":\"string\",\"format\":\"email\"}}}");
        IllegalStateException ex = assertThrows(IllegalStateException.class, () -> new BridgeSchemaValidator(s));
        assertTrue(ex.getMessage().contains("format"));
        assertThrows(IllegalStateException.class, () -> new BridgeSchemaValidator(JSON.readTree("{\"$ref\":\"#/$defs/Absente\"}")));
    }

    @Test
    void journalFichierSansChargeUtile(@TempDir Path dir) throws Exception {
        BridgeAuditLog log = new BridgeAuditLog(dir);
        BridgeDispatcher d = new BridgeDispatcher(Map.of(), u -> true, log, SCHEMA);
        d.dispatch("{\"v\":1,\"id\":\"r07-test-0001\",\"kind\":\"command\",\"type\":\"fs.readAny\",\"payload\":{\"path\":\"/etc/passwd\"}}",
                ORIGIN + "/").get();
        Path file = dir.resolve(BridgeAuditLog.fileName(LocalDate.now(ZoneOffset.UTC)));
        List<String> lines = Files.readAllLines(file);
        assertEquals(1, lines.size());
        JsonNode line = JSON.readTree(lines.get(0));
        assertEquals("REJECTED", line.get("event").asText());
        assertEquals("UNKNOWN_COMMAND", line.get("code").asText());
        assertEquals("r07-test-0001", line.get("id").asText());
        assertFalse(lines.get(0).contains("passwd"), "aucune charge utile dans le journal");
    }

    @Test
    void anciensJournauxPurges(@TempDir Path dir) throws Exception {
        Path old = dir.resolve(BridgeAuditLog.fileName(LocalDate.now(ZoneOffset.UTC).minusDays(30)));
        Path recent = dir.resolve(BridgeAuditLog.fileName(LocalDate.now(ZoneOffset.UTC).minusDays(2)));
        Path other = dir.resolve("autre.txt");
        for (Path p : List.of(old, recent, other)) Files.writeString(p, "x");
        new BridgeAuditLog(dir);
        assertFalse(Files.exists(old));
        assertTrue(Files.exists(recent));
        assertTrue(Files.exists(other));
    }

    private static JsonNode schemaJson() {
        try (var in = BridgeSchemaValidator.class.getResourceAsStream(BridgeSchemaValidator.RESOURCE)) {
            return JSON.readTree(in);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }
}
