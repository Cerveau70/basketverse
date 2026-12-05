package com.basketverse.desktop.bridge;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;

import java.io.IOException;
import java.lang.System.Logger;
import java.lang.System.Logger.Level;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Comparator;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.stream.Stream;

/**
 * Journal des échanges du pont (§8.2 : « toute autre commande est rejetée et journalisée », R-07).
 *
 * <p>Les rejets et erreurs internes sont écrits dans {@code bridge-AAAA-MM-JJ.log} (une ligne JSON
 * par événement, 14 jours conservés) et gardés en mémoire pour les tests et le diagnostic.
 * Aucune charge utile n'est journalisée : seulement l'identifiant, le type assaini et le motif.</p>
 */
public class BridgeAuditLog {

    public record Rejection(String id, String type, String code, String message) {}

    private static final Logger LOG = System.getLogger("basketverse.bridge");
    private static final int KEEP_DAYS = 14;

    private final List<Rejection> recentRejections = new CopyOnWriteArrayList<>();
    private final ObjectMapper json = new ObjectMapper();
    private final Path directory;

    /** Journal en mémoire et dans la console uniquement (tests). */
    public BridgeAuditLog() {
        this(null);
    }

    /** @param directory dossier des journaux, ou null pour ne pas écrire de fichier */
    public BridgeAuditLog(Path directory) {
        this.directory = directory;
        if (directory != null) purgeOldFiles();
    }

    public Path directory() {
        return directory;
    }

    public void accepted(String id, String type) {
        LOG.log(Level.DEBUG, "pont · accepté id={0} type={1}", id, type);
    }

    public void rejected(String id, String type, String code, String message) {
        LOG.log(Level.WARNING, "pont · REJETÉ id={0} type={1} code={2} motif={3}", id, type, code, message);
        recentRejections.add(new Rejection(id, type, code, message));
        if (recentRejections.size() > 200) recentRejections.remove(0);
        write("REJECTED", id, type, code, message);
    }

    public void internalError(String id, String type, Throwable error) {
        LOG.log(Level.ERROR, "pont · erreur interne id=" + id + " type=" + type, error);
        write("INTERNAL_ERROR", id, type, "INTERNAL", String.valueOf(error.getMessage()));
    }

    public List<Rejection> recentRejections() {
        return List.copyOf(recentRejections);
    }

    private synchronized void write(String event, String id, String type, String code, String message) {
        if (directory == null) return;
        ObjectNode line = json.createObjectNode();
        line.put("at", Instant.now().toString());
        line.put("event", event);
        line.put("id", id);
        line.put("type", type);
        line.put("code", code);
        line.put("message", message == null ? "" : message.substring(0, Math.min(message.length(), 300)));
        try {
            Files.createDirectories(directory);
            Files.writeString(directory.resolve(fileName(LocalDate.now(ZoneOffset.UTC))), line + System.lineSeparator(),
                    StandardCharsets.UTF_8, StandardOpenOption.CREATE, StandardOpenOption.APPEND);
        } catch (IOException e) {
            LOG.log(Level.WARNING, "journal du pont non écrit : " + e.getMessage());
        }
    }

    static String fileName(LocalDate day) {
        return "bridge-" + day + ".log";
    }

    private void purgeOldFiles() {
        String oldest = fileName(LocalDate.now(ZoneOffset.UTC).minusDays(KEEP_DAYS));
        try (Stream<Path> files = Files.exists(directory) ? Files.list(directory) : Stream.empty()) {
            files.filter(f -> f.getFileName().toString().matches("bridge-\\d{4}-\\d{2}-\\d{2}\\.log"))
                    .filter(f -> f.getFileName().toString().compareTo(oldest) < 0)
                    .sorted(Comparator.naturalOrder())
                    .forEach(f -> {
                        try {
                            Files.deleteIfExists(f);
                        } catch (IOException ignored) {
                            // purge au prochain démarrage
                        }
                    });
        } catch (IOException ignored) {
            // dossier illisible : rien à purger
        }
    }
}
