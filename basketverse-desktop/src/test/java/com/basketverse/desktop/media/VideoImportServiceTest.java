package com.basketverse.desktop.media;

import com.basketverse.desktop.bridge.BridgeDispatcher.BridgeException;
import com.basketverse.desktop.bridge.BridgeSchemaValidator;
import com.basketverse.desktop.server.LocalAppServer;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.CompletionException;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

/**
 * Import de bout en bout avec le vrai FFmpeg : embarqué (Maven) ou désigné par -Dbasketverse.ffmpeg.
 * Ignoré si FFmpeg n'est pas disponible.
 */
class VideoImportServiceTest {

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final BridgeSchemaValidator SCHEMA = BridgeSchemaValidator.fromClasspath();

    @TempDir Path dir;
    private LocalAppServer server;
    private VideoImportService service;
    private FfmpegTools tools;
    private final List<ObjectNode> events = new CopyOnWriteArrayList<>();

    @BeforeEach
    void setUp() throws Exception {
        try {
            tools = FfmpegTools.locate();
        } catch (IllegalStateException e) {
            assumeTrue(false, "FFmpeg indisponible : " + e.getMessage());
        }
        Path web = Files.createDirectories(dir.resolve("web"));
        Files.writeString(web.resolve("index.html"), "<!doctype html>");
        server = new LocalAppServer(web, null);
        service = new VideoImportService(server, dir.resolve("media"), () -> tools, events::add);
    }

    @AfterEach
    void tearDown() {
        if (service != null) service.close();
        if (server != null) server.close();
    }

    /** Vidéo MPEG-4 Part 2 + AAC (encodeurs internes de FFmpeg) : comme le H.264, illisible par le Chromium embarqué. */
    private Path sample(String name, String... codecArgs) throws Exception {
        Path out = dir.resolve(name);
        List<String> cmd = new java.util.ArrayList<>(List.of(tools.ffmpeg().toString(), "-hide_banner", "-loglevel", "error", "-y",
                "-f", "lavfi", "-i", "testsrc2=size=320x240:rate=25:duration=2",
                "-f", "lavfi", "-i", "sine=frequency=440:duration=2"));
        cmd.addAll(List.of(codecArgs));
        cmd.add(out.toString());
        Process p = new ProcessBuilder(cmd).redirectErrorStream(true).start();
        String log = new String(p.getInputStream().readAllBytes());
        // Générateurs lavfi absents d'une version de FFmpeg : essai ignoré plutôt qu'en échec.
        assumeTrue(p.waitFor(60, TimeUnit.SECONDS) && p.exitValue() == 0, "Vidéo d'essai non générée : " + log);
        return out;
    }

    private JsonNode importNow(Path file) {
        return service.importVideo(server.registerMedia(file)).join();
    }

    private void assertContract(String type, JsonNode payload) {
        ObjectNode msg = JSON.createObjectNode().put("v", 1).put("id", "abcdef12-3456").put("kind", type.equals("video.progress") ? "event" : "reply").put("type", type);
        msg.set("payload", payload);
        String def = type.equals("video.progress") ? "#/$defs/EventMessage" : "#/$defs/ReplyMessage";
        assertEquals(List.of(), SCHEMA.validate(msg, def));
    }

    @Test
    void mp4NonLisibleConvertiEnWebmAvecProgression() throws Exception {
        Path mp4 = sample("match.mp4", "-c:v", "mpeg4", "-c:a", "aac", "-shortest");
        JsonNode reply = importNow(mp4);
        assertContract("video.imported", reply);
        assertEquals("processing", reply.at("/metadata/status").asText());
        assertTrue(reply.at("/metadata/transcoded").asBoolean());
        assertEquals(2000, reply.at("/metadata/durationMs").asLong(), 100);
        assertFalse(reply.toString().contains(dir.toString()), "aucun chemin disque vers React");

        service.awaitIdle(Duration.ofMinutes(2));
        ObjectNode last = events.get(events.size() - 1);
        events.forEach(e -> assertContract("video.progress", e));
        assertEquals("ready", last.get("status").asText(), last.toString());
        assertEquals(reply.get("id").asText(), last.get("id").asText());
        assertTrue(last.at("/metadata/url").asText().startsWith(server.origin() + "/local-media/"));
        assertFalse(last.toString().contains(dir.toString()));

        // Le fichier converti est un WebM lisible tel quel : l'importer ne relance pas de conversion.
        Path webm;
        try (var files = Files.list(dir.resolve("media"))) {
            webm = files.filter(f -> f.toString().endsWith(".webm")).findFirst().orElseThrow();
        }
        JsonNode again = importNow(webm);
        assertEquals("ready", again.at("/metadata/status").asText());
        assertFalse(again.at("/metadata/transcoded").asBoolean());
        assertEquals("opus", again.at("/metadata/audioCodec").asText());
    }

    @Test
    void fichierNonVideoRefuse() throws Exception {
        Path exe = Files.write(dir.resolve("virus.mp4"), "MZ\u0090 pas une vidéo".getBytes());
        CompletionException e = assertThrows(CompletionException.class, () -> importNow(exe));
        assertEquals("INVALID_PAYLOAD", ((BridgeException) e.getCause()).code());
        Path vide = Files.createFile(dir.resolve("vide.webm"));
        CompletionException e2 = assertThrows(CompletionException.class, () -> importNow(vide));
        assertEquals("INVALID_PAYLOAD", ((BridgeException) e2.getCause()).code());
    }

    @Test
    void sourceInconnueRefusee() {
        CompletionException e = assertThrows(CompletionException.class, () -> service.importVideo("00000000-0000-0000-0000-000000000000").join());
        assertEquals("INVALID_PAYLOAD", ((BridgeException) e.getCause()).code());
    }
}
