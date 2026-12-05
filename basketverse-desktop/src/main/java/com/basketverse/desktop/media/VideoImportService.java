package com.basketverse.desktop.media;

import com.basketverse.desktop.bridge.BridgeDispatcher.BridgeException;
import com.basketverse.desktop.server.LocalAppServer;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.lang.System.Logger;
import java.lang.System.Logger.Level;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Duration;
import java.time.Instant;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;
import java.util.function.Supplier;
import java.util.stream.Stream;

/**
 * Import vidéo (F-VID-01, phase 5) : contrôle du fichier choisi dans la boîte de dialogue native,
 * analyse par ffprobe puis, si le Chromium embarqué ne sait pas la lire (H.264, H.265, AAC…),
 * conversion en WebM (VP9 + Opus) dans {@code ~/.basketverse/media}.
 *
 * <p>La réponse à {@code video.import} part dès l'analyse terminée ; la conversion se poursuit en
 * arrière-plan et son avancement est envoyé par l'événement {@code video.progress}. React ne reçoit
 * jamais de chemin disque : uniquement un identifiant et une URL du serveur local.</p>
 */
public final class VideoImportService implements AutoCloseable {

    /** Taille maximale acceptée : un match complet en haute définition. */
    public static final long MAX_BYTES = 8L * 1024 * 1024 * 1024;
    private static final Duration KEEP = Duration.ofDays(30);
    private static final long PROGRESS_INTERVAL_MS = 250;
    private static final Logger LOG = System.getLogger("basketverse.video");

    private final LocalAppServer server;
    private final Path mediaDir;
    private final Supplier<FfmpegTools> toolsSupplier;
    private final Consumer<ObjectNode> emitProgress;
    private final ObjectMapper json = new ObjectMapper();
    private final ExecutorService probes = Executors.newCachedThreadPool(daemon("video-probe"));
    private final ExecutorService transcodes = Executors.newSingleThreadExecutor(daemon("video-transcode"));
    private final Set<Process> running = ConcurrentHashMap.newKeySet();
    private volatile FfmpegTools tools;

    /**
     * @param emitProgress reçoit la charge utile de chaque événement {@code video.progress}
     */
    public VideoImportService(LocalAppServer server, Path mediaDir, Supplier<FfmpegTools> tools, Consumer<ObjectNode> emitProgress) {
        this.server = server;
        this.mediaDir = mediaDir;
        this.toolsSupplier = tools;
        this.emitProgress = emitProgress;
        cleanUp();
    }

    public CompletableFuture<JsonNode> importVideo(String handle) {
        return CompletableFuture.supplyAsync(() -> {
            Path source = server.mediaPath(handle)
                    .orElseThrow(() -> new BridgeException("INVALID_PAYLOAD", "Source inconnue"));
            try {
                long size = Files.size(source);
                if (size == 0) throw new BridgeException("INVALID_PAYLOAD", "Fichier vide");
                if (size > MAX_BYTES) throw new BridgeException("INVALID_PAYLOAD", "Vidéo trop volumineuse (8 Go au plus)");
                MediaProbe.Container container = MediaProbe.sniff(head(source));
                if (container == MediaProbe.Container.UNKNOWN) {
                    throw new BridgeException("INVALID_PAYLOAD", "Format non pris en charge : MP4 (H.264) ou WebM attendu");
                }
                MediaProbe.Info info = MediaProbe.parse(probe(source));
                if (info.videoCodec() == null) throw new BridgeException("INVALID_PAYLOAD", "Le fichier ne contient pas de piste vidéo");

                String id = UUID.randomUUID().toString();
                String name = source.getFileName().toString();
                if (MediaProbe.playableByEmbeddedChromium(container, info)) {
                    ObjectNode meta = metadata(name, size, "ready", false, info.width(), info.height(), info, info.videoCodec(), info.audioCodec());
                    meta.put("url", server.mediaUrl(handle));
                    return reply(id, meta);
                }
                FfmpegTools.Encoders enc = tools().encoders();
                int[] out = Transcode.outputSize(info.width(), info.height());
                ObjectNode meta = metadata(name, size, "processing", true, out[0], out[1], info, codecName(enc.video()), info.audioCodec() == null ? null : "opus");
                transcodes.submit(() -> transcode(id, source, info, enc, meta));
                return reply(id, meta);
            } catch (BridgeException e) {
                throw e;
            } catch (IOException e) {
                throw new BridgeException("IO_ERROR", "Lecture de la vidéo impossible");
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new BridgeException("CANCELLED", "Import interrompu");
            } catch (RuntimeException e) {
                LOG.log(Level.ERROR, "Analyse vidéo impossible", e);
                throw new BridgeException("INTERNAL", "Analyse de la vidéo impossible");
            }
        }, probes);
    }

    private void transcode(String id, Path source, MediaProbe.Info info, FfmpegTools.Encoders enc, ObjectNode meta) {
        Path part = mediaDir.resolve(id + ".webm.part");
        Path target = mediaDir.resolve(id + ".webm");
        Process process = null;
        try {
            Files.createDirectories(mediaDir);
            emit(id, "processing", 0, null, null);
            process = new ProcessBuilder(Transcode.command(tools().ffmpeg(), source, part, enc, info.fps()))
                    .redirectError(ProcessBuilder.Redirect.PIPE).start();
            running.add(process);
            StringBuilder errors = new StringBuilder();
            drain(process.getErrorStream(), errors);
            long lastEmit = 0;
            try (BufferedReader out = new BufferedReader(new InputStreamReader(process.getInputStream(), StandardCharsets.UTF_8))) {
                for (String line; (line = out.readLine()) != null; ) {
                    double p = Transcode.progress(line, info.durationMs());
                    long now = System.currentTimeMillis();
                    if (p >= 0 && p < 1 && now - lastEmit >= PROGRESS_INTERVAL_MS) {
                        emit(id, "processing", p, null, null);
                        lastEmit = now;
                    }
                }
            }
            int code = process.waitFor();
            if (transcodes.isShutdown()) return;
            if (code != 0 || !Files.isRegularFile(part)) {
                LOG.log(Level.WARNING, "Conversion échouée (code " + code + ") : " + tail(errors));
                emit(id, "failed", 0, null, "La conversion de la vidéo a échoué");
                return;
            }
            Files.move(part, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            String handle = server.registerMedia(target);
            ObjectNode ready = meta.deepCopy();
            ready.put("status", "ready");
            ready.put("url", server.mediaUrl(handle));
            emit(id, "ready", 1, ready, null);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } catch (Exception e) {
            LOG.log(Level.ERROR, "Conversion vidéo impossible", e);
            emit(id, "failed", 0, null, "La conversion de la vidéo a échoué");
        } finally {
            if (process != null) running.remove(process);
            try {
                Files.deleteIfExists(part);
            } catch (IOException ignored) {
                // nettoyé au prochain démarrage
            }
        }
    }

    private void emit(String id, String status, double progress, ObjectNode metadata, String message) {
        ObjectNode p = json.createObjectNode();
        p.put("id", id);
        p.put("status", status);
        p.put("progress", Math.round(progress * 1000) / 1000.0);
        if (metadata != null) p.set("metadata", metadata);
        if (message != null) p.put("message", message);
        emitProgress.accept(p);
    }

    private ObjectNode reply(String id, ObjectNode meta) {
        ObjectNode n = json.createObjectNode();
        n.put("id", id);
        n.set("metadata", meta);
        return n;
    }

    private ObjectNode metadata(String name, long size, String status, boolean transcoded, int width, int height,
                                MediaProbe.Info info, String videoCodec, String audioCodec) {
        ObjectNode m = json.createObjectNode();
        m.put("name", name.length() > 260 ? name.substring(0, 260) : name);
        m.put("sizeBytes", size);
        m.put("status", status);
        m.put("transcoded", transcoded);
        if (info.durationMs() > 0) m.put("durationMs", info.durationMs());
        if (width > 0 && height > 0) {
            m.put("width", Math.min(width, 16384));
            m.put("height", Math.min(height, 16384));
        }
        if (info.fps() > 0 && info.fps() <= 1000) m.put("fps", info.fps());
        if (videoCodec != null) m.put("videoCodec", clip(videoCodec));
        if (audioCodec != null) m.put("audioCodec", clip(audioCodec));
        return m;
    }

    private JsonNode probe(Path source) throws IOException, InterruptedException {
        Process p = new ProcessBuilder(tools().ffprobe().toString(), "-v", "error", "-print_format", "json",
                "-show_format", "-show_streams", source.toString()).redirectError(ProcessBuilder.Redirect.DISCARD).start();
        byte[] out = p.getInputStream().readAllBytes();
        if (!p.waitFor(60, TimeUnit.SECONDS)) {
            p.destroyForcibly();
            throw new BridgeException("INTERNAL", "Analyse de la vidéo trop longue");
        }
        if (p.exitValue() != 0) throw new BridgeException("INVALID_PAYLOAD", "Vidéo illisible ou endommagée");
        return json.readTree(out);
    }

    private FfmpegTools tools() {
        FfmpegTools t = tools;
        if (t == null) {
            synchronized (this) {
                if (tools == null) tools = toolsSupplier.get();
                t = tools;
            }
        }
        return t;
    }

    private static byte[] head(Path file) throws IOException {
        try (InputStream in = Files.newInputStream(file)) {
            return in.readNBytes(16);
        }
    }

    private static String codecName(String encoder) {
        return switch (encoder) {
            case "libvpx-vp9" -> "vp9";
            case "libvpx" -> "vp8";
            default -> "av1";
        };
    }

    private static String clip(String s) {
        return s.length() > 40 ? s.substring(0, 40) : s;
    }

    private static void drain(InputStream in, StringBuilder sink) {
        Thread t = new Thread(() -> {
            try (BufferedReader r = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
                for (String line; (line = r.readLine()) != null; ) {
                    synchronized (sink) {
                        sink.append(line).append('\n');
                        if (sink.length() > 8000) sink.delete(0, sink.length() - 4000);
                    }
                }
            } catch (IOException ignored) {
                // processus terminé
            }
        }, "video-transcode-stderr");
        t.setDaemon(true);
        t.start();
    }

    private static String tail(StringBuilder sb) {
        synchronized (sb) {
            return sb.length() > 1000 ? sb.substring(sb.length() - 1000) : sb.toString();
        }
    }

    /** Supprime les conversions interrompues et les vidéos converties de plus de 30 jours. */
    private void cleanUp() {
        if (!Files.isDirectory(mediaDir)) return;
        Instant limit = Instant.now().minus(KEEP);
        try (Stream<Path> files = Files.list(mediaDir)) {
            files.filter(f -> {
                String n = f.getFileName().toString();
                try {
                    return n.endsWith(".webm.part") || (n.endsWith(".webm") && Files.getLastModifiedTime(f).toInstant().isBefore(limit));
                } catch (IOException e) {
                    return false;
                }
            }).forEach(f -> {
                try {
                    Files.deleteIfExists(f);
                } catch (IOException ignored) {
                    // fichier ouvert ailleurs : prochain démarrage
                }
            });
        } catch (IOException ignored) {
            // dossier illisible
        }
    }

    /** À la fermeture de l'application : arrêt des conversions en cours. */
    @Override
    public void close() {
        running.forEach(p -> p.descendants().forEach(ProcessHandle::destroy));
        running.forEach(Process::destroy);
        transcodes.shutdownNow();
        probes.shutdownNow();
    }

    /** Pour les tests : attend la fin des conversions en file. */
    void awaitIdle(Duration timeout) throws Exception {
        transcodes.submit(() -> { }).get(timeout.toMillis(), TimeUnit.MILLISECONDS);
    }

    private static java.util.concurrent.ThreadFactory daemon(String name) {
        return r -> {
            Thread t = new Thread(r, name);
            t.setDaemon(true);
            return t;
        };
    }
}
