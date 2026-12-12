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
import java.util.concurrent.CompletableFuture;
import java.util.function.Supplier;

/**
 * Implémentations natives des commandes de la liste blanche (phase 5, « fonctions natives ») :
 * boîtes de dialogue de fichiers, import vidéo avec conversion, exports PNG/PDF, notifications
 * système, préférences et informations de l'application.
 */
public final class NativeCommands {

    private static final long MAX_EXPORT_BYTES = 50L * 1024 * 1024;

    private final ObjectMapper json = new ObjectMapper();
    private final Supplier<Window> owner;
    private final LocalAppServer server;
    private final String appVersion;
    private final String chromiumVersion;
    private final AppPreferences prefs;
    private final VideoImport videos;
    private final Notifier notifier;
    private final com.basketverse.desktop.media.VideoExportService exports;
    private final java.util.prefs.Preferences folders = java.util.prefs.Preferences.userRoot().node("basketverse/folders");

    /** Import vidéo (voir com.basketverse.desktop.media.VideoImportService). */
    @FunctionalInterface
    public interface VideoImport {
        CompletableFuture<JsonNode> importVideo(String handle);
    }

    /** Affiche une notification système et renvoie son identifiant. */
    @FunctionalInterface
    public interface Notifier {
        String show(String title, String body, String level);
    }

    public NativeCommands(Supplier<Window> owner, LocalAppServer server, String appVersion, String chromiumVersion,
                          AppPreferences prefs, VideoImport videos, Notifier notifier, com.basketverse.desktop.media.VideoExportService exports) {
        this.exports = exports;
        this.prefs = prefs;
        this.videos = videos;
        this.notifier = notifier;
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
        h.put("video.export", this::videoExport);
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
        n.put("bridgeVersion", BridgeDispatcher.VERSION);
        if (chromiumVersion != null && chromiumVersion.matches("[0-9.]{1,40}")) n.put("chromium", chromiumVersion);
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
            initialFolder(chooser, "open");
            List<String> globs = accept.stream().filter(a -> a.startsWith(".")).map(a -> "*" + a).toList();
            if (!globs.isEmpty()) chooser.getExtensionFilters().add(new FileChooser.ExtensionFilter("Fichiers acceptés", globs));
            List<File> files = multiple ? chooser.showOpenMultipleDialog(owner.get()) : single(chooser.showOpenDialog(owner.get()));
            ObjectNode out = json.createObjectNode();
            ArrayNode arr = out.putArray("files");
            if (files != null) {
                if (!files.isEmpty()) remember("open", files.get(0));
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
        return videos.importVideo(handle);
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
            initialFolder(chooser, "export");
            chooser.setInitialFileName(name + "." + type);
            chooser.getExtensionFilters().add(new FileChooser.ExtensionFilter(type.toUpperCase(Locale.ROOT), "*." + type));
            File target = chooser.showSaveDialog(owner.get());
            if (target == null) throw new BridgeDispatcher.BridgeException("CANCELLED", "Export annulé");
            remember("export", target);
            String fileName = target.getName();
            if (!fileName.toLowerCase(Locale.ROOT).endsWith("." + type)) target = new File(target.getParentFile(), fileName + "." + type);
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

    /**
     * Export de la vidéo annotée (F-VID-10), reçue par morceaux dans l'ordre. Au dernier : boîte de dialogue
     * native, puis enregistrement en WebM ou conversion MP4 par FFmpeg. React ne connaît que le nom du fichier.
     */
    private CompletableFuture<JsonNode> videoExport(JsonNode p) {
        String id = p.path("exportId").asText("");
        String format = p.path("format").asText("");
        if (!format.equals("webm") && !format.equals("mp4")) {
            return CompletableFuture.failedFuture(new BridgeDispatcher.BridgeException("INVALID_PAYLOAD", "Format d'export non pris en charge"));
        }
        final int received;
        try {
            byte[] bytes = Base64.getDecoder().decode(p.path("chunk").asText(""));
            received = exports.append(id, p.path("index").asInt(-1), bytes, System.currentTimeMillis());
        } catch (IllegalArgumentException | com.basketverse.desktop.media.VideoExportService.ExportException e) {
            exports.discard(id);
            return CompletableFuture.failedFuture(new BridgeDispatcher.BridgeException("INVALID_PAYLOAD", e.getMessage() == null ? "Contenu invalide" : e.getMessage()));
        } catch (java.io.IOException e) {
            exports.discard(id);
            return CompletableFuture.failedFuture(new BridgeDispatcher.BridgeException("IO_ERROR", "Écriture impossible"));
        }
        ObjectNode ack = json.createObjectNode();
        ack.put("exportId", id);
        ack.put("received", received);
        if (!p.path("last").asBoolean(false)) return CompletableFuture.completedFuture(ack);

        Path webm = exports.take(id);
        String name = p.path("suggestedName").asText("video").replaceAll("[\\\\/:*?\"<>|]", "_");
        return onFx(() -> {
            FileChooser chooser = new FileChooser();
            chooser.setTitle("Enregistrer la vidéo annotée");
            initialFolder(chooser, "export");
            chooser.setInitialFileName(name + "." + format);
            chooser.getExtensionFilters().add(new FileChooser.ExtensionFilter(format.equals("mp4") ? "Vidéo MP4" : "Vidéo WebM", "*." + format));
            File target = chooser.showSaveDialog(owner.get());
            if (target == null) {
                try { Files.deleteIfExists(webm); } catch (Exception ignored) { /* temporaire */ }
                throw new BridgeDispatcher.BridgeException("CANCELLED", "Export annulé");
            }
            remember("export", target);
            if (!target.getName().toLowerCase(Locale.ROOT).endsWith("." + format)) target = new File(target.getParentFile(), target.getName() + "." + format);
            return target.toPath();
        }).thenCompose(target -> exports.finish(webm, target, format)).handle((path, err) -> {
            if (err != null) {
                Throwable cause = err instanceof java.util.concurrent.CompletionException && err.getCause() != null ? err.getCause() : err;
                if (cause instanceof BridgeDispatcher.BridgeException be) throw be;
                throw new BridgeDispatcher.BridgeException("IO_ERROR", cause.getMessage() == null ? "Export impossible" : cause.getMessage());
            }
            ack.put("path", path.getFileName().toString());
            return ack;
        });
    }

    private CompletableFuture<JsonNode> notifyShow(JsonNode p) {
        return onFx(() -> {
            ObjectNode n = json.createObjectNode();
            n.put("id", notifier.show(p.path("title").asText(), p.path("body").asText(), p.path("level").asText("info")));
            return n;
        });
    }

    /** Dernier dossier utilisé, par usage (ouverture ou export) : retrouvé d'une session à l'autre. */
    private void initialFolder(FileChooser chooser, String usage) {
        String dir = folders.get(usage, null);
        if (dir != null && new File(dir).isDirectory()) chooser.setInitialDirectory(new File(dir));
    }

    private void remember(String usage, File file) {
        File dir = file.getParentFile();
        if (dir != null) folders.put(usage, dir.getAbsolutePath());
    }

    private CompletableFuture<JsonNode> prefsGet(JsonNode p) {
        String key = p.path("key").asText("");
        ObjectNode n = json.createObjectNode();
        n.put("key", key);
        n.set("value", prefs.get(key));
        return CompletableFuture.completedFuture(n);
    }

    private CompletableFuture<JsonNode> prefsSet(JsonNode p) {
        String key = p.path("key").asText("");
        // L'abonné JavaFX (thème…) est notifié par AppPreferences ; aucun écho n'est renvoyé à React.
        prefs.set(key, p.path("value"));
        ObjectNode n = json.createObjectNode();
        n.put("key", key);
        n.set("value", p.path("value"));
        return CompletableFuture.completedFuture(n);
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
