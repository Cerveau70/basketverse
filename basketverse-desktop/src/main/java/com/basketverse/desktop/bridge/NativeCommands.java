package com.basketverse.desktop.bridge;

import com.basketverse.desktop.server.LocalAppServer;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import javafx.application.Platform;
import javafx.stage.FileChooser;
import javafx.stage.Window;

import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.function.Supplier;
import java.util.prefs.Preferences;

/**
 * Implémentations natives des commandes de la liste blanche.
 * Phase 0 : file.open, export.save, prefs, app.info opérationnels ; video.import et
 * notify.show minimaux (complétés en phase 5).
 */
public final class NativeCommands {

    private static final Set<String> PREF_KEYS = Set.of("theme", "reducedMotion", "sounds", "locale", "lastTeamId");
    private static final long MAX_EXPORT_BYTES = 50L * 1024 * 1024;

    private final ObjectMapper json = new ObjectMapper();
    private final Supplier<Window> owner;
    private final LocalAppServer server;
    private final String appVersion;
    private final String chromiumVersion;
    private final Preferences prefs = Preferences.userRoot().node("basketverse");

    public NativeCommands(Supplier<Window> owner, LocalAppServer server, String appVersion, String chromiumVersion) {
        this.owner = owner;
        this.server = server;
        this.appVersion = appVersion;
        this.chromiumVersion = chromiumVersion;
    }

    public Map<String, BridgeDispatcher.Handler> handlers() {
        Map<String, BridgeDispatcher.Handler> h = new HashMap<>();
        h.put("app.info", p -> CompletableFuture.completedFuture(appInfo()));
        h.put("file.open", this::fileOpen);
        h.put("video.import", this::videoImport);
        h.put("export.save", this::exportSave);
        h.put("notify.show", this::notifyShow);
        h.put("prefs.get", this::prefsGet);
        h.put("prefs.set", this::prefsSet);
        return h;
    }

    private JsonNode appInfo() {
        ObjectNode n = json.createObjectNode();
        n.put("version", appVersion);
        n.put("os", currentOs());
        n.put("runtime", "jcef");
        n.put("chromium", chromiumVersion);
        return n;
    }

    static String currentOs() {
        String os = System.getProperty("os.name", "").toLowerCase(Locale.ROOT);
        if (os.contains("win")) return "windows";
        if (os.contains("mac")) return "macos";
        return "linux";
    }

    /** Boîte de dialogue native ; React reçoit un identifiant opaque et une URL locale, jamais le chemin (§8.2). */
    private CompletableFuture<JsonNode> fileOpen(JsonNode p) {
        List<String> accept = new ArrayList<>();
        p.path("accept").forEach(a -> accept.add(a.asText()));
        boolean multiple = p.path("multiple").asBoolean(false);
        return onFx(() -> {
            FileChooser chooser = new FileChooser();
            chooser.setTitle("Choisir un fichier");
            List<String> globs = accept.stream().filter(a -> a.startsWith(".")).map(a -> "*" + a).toList();
            if (!globs.isEmpty()) chooser.getExtensionFilters().add(new FileChooser.ExtensionFilter("Fichiers acceptés", globs));
            List<File> files = multiple ? chooser.showOpenMultipleDialog(owner.get()) : single(chooser.showOpenDialog(owner.get()));
            ObjectNode out = json.createObjectNode();
            ArrayNode arr = out.putArray("files");
            if (files != null) {
                for (File f : files) {
                    String handle = server.registerMedia(f.toPath());
                    ObjectNode n = arr.addObject();
                    n.put("handle", handle);
                    n.put("name", f.getName());
                    n.put("size", f.length());
                    n.put("mime", LocalAppServer.mimeOf(f.getName()));
                    n.put("url", server.mediaUrl(handle));
                }
            }
            return out;
        });
    }

    private CompletableFuture<JsonNode> videoImport(JsonNode p) {
        String handle = p.path("source").asText("");
        if (!server.hasMedia(handle)) {
            return CompletableFuture.failedFuture(new BridgeDispatcher.BridgeException("INVALID_PAYLOAD", "Source inconnue"));
        }
        ObjectNode n = json.createObjectNode();
        n.put("id", handle);
        n.putObject("metadata").put("url", server.mediaUrl(handle));
        return CompletableFuture.completedFuture(n);
    }

    private CompletableFuture<JsonNode> exportSave(JsonNode p) {
        String type = p.path("type").asText("");
        if (!type.equals("png") && !type.equals("pdf")) {
            return CompletableFuture.failedFuture(new BridgeDispatcher.BridgeException("INVALID_PAYLOAD", "Type d'export non pris en charge"));
        }
        String name = p.path("suggestedName").asText("export").replaceAll("[\\\\/:*?\"<>|]", "_");
        String data = p.path("payload").asText("");
        int comma = data.indexOf(',');
        if (data.startsWith("data:") && comma > 0) data = data.substring(comma + 1);
        final byte[] bytes;
        try {
            bytes = Base64.getDecoder().decode(data);
        } catch (IllegalArgumentException e) {
            return CompletableFuture.failedFuture(new BridgeDispatcher.BridgeException("INVALID_PAYLOAD", "Contenu base64 invalide"));
        }
        if (bytes.length > MAX_EXPORT_BYTES) {
            return CompletableFuture.failedFuture(new BridgeDispatcher.BridgeException("INVALID_PAYLOAD", "Export trop volumineux"));
        }
        return onFx(() -> {
            FileChooser chooser = new FileChooser();
            chooser.setTitle("Enregistrer l'export");
            chooser.setInitialFileName(name + "." + type);
            chooser.getExtensionFilters().add(new FileChooser.ExtensionFilter(type.toUpperCase(Locale.ROOT), "*." + type));
            File target = chooser.showSaveDialog(owner.get());
            if (target == null) throw new BridgeDispatcher.BridgeException("CANCELLED", "Export annulé");
            return target.toPath();
        }).thenApply(path -> {
            try {
                Files.write(path, bytes);
            } catch (Exception e) {
                throw new BridgeDispatcher.BridgeException("IO_ERROR", "Écriture impossible");
            }
            ObjectNode n = json.createObjectNode();
            n.put("path", path.getFileName().toString());
            return n;
        });
    }

    private CompletableFuture<JsonNode> notifyShow(JsonNode p) {
        // Phase 5 : notification système. Phase 0 : journalisation seulement.
        System.getLogger("basketverse.notify").log(System.Logger.Level.INFO,
                "[{0}] {1} — {2}", p.path("level").asText(), p.path("title").asText(), p.path("body").asText());
        ObjectNode n = json.createObjectNode();
        n.put("id", UUID.randomUUID().toString());
        return CompletableFuture.completedFuture(n);
    }

    private CompletableFuture<JsonNode> prefsGet(JsonNode p) {
        String key = checkedKey(p);
        ObjectNode n = json.createObjectNode();
        n.put("key", key);
        String raw = prefs.get(key, null);
        try {
            n.set("value", raw == null ? json.nullNode() : json.readTree(raw));
        } catch (Exception e) {
            n.set("value", json.nullNode());
        }
        return CompletableFuture.completedFuture(n);
    }

    private CompletableFuture<JsonNode> prefsSet(JsonNode p) {
        String key = checkedKey(p);
        String serialized = p.path("value").toString();
        if (serialized.length() > Preferences.MAX_VALUE_LENGTH) {
            throw new BridgeDispatcher.BridgeException("INVALID_PAYLOAD", "Valeur trop longue");
        }
        prefs.put(key, serialized);
        ObjectNode n = json.createObjectNode();
        n.put("key", key);
        n.set("value", p.path("value"));
        return CompletableFuture.completedFuture(n);
    }

    private static String checkedKey(JsonNode p) {
        String key = p.path("key").asText("");
        if (!PREF_KEYS.contains(key)) throw new BridgeDispatcher.BridgeException("INVALID_PAYLOAD", "Préférence inconnue");
        return key;
    }

    private static <T> List<T> single(T item) {
        return item == null ? null : List.of(item);
    }

    private static <T> CompletableFuture<T> onFx(java.util.concurrent.Callable<T> task) {
        CompletableFuture<T> f = new CompletableFuture<>();
        Platform.runLater(() -> {
            try {
                f.complete(task.call());
            } catch (Throwable t) {
                f.completeExceptionally(t);
            }
        });
        return f;
    }

}
