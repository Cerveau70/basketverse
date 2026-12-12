package com.basketverse.desktop.media;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;

/**
 * Export de la vidéo annotée (F-VID-10), côté JavaFX. React rend la vidéo (WebM) avec le moteur de surimpression
 * commun et l'envoie par morceaux : ce service les assemble dans l'ordre dans un fichier temporaire, puis
 * l'enregistre tel quel (WebM) ou le convertit en MP4 avec FFmpeg (H.264 si un encodeur est disponible, sinon
 * MPEG-4, toujours présent dans la version LGPL ; son AAC).
 */
public final class VideoExportService implements AutoCloseable {

    /** Taille maximale d'un export assemblé. */
    public static final long MAX_BYTES = 4L * 1024 * 1024 * 1024;
    /** Un export abandonné (plus de morceaux depuis 15 min) est supprimé. */
    static final long IDLE_MS = 15 * 60 * 1000;

    /** Erreur de l'utilisateur ou du contenu (mauvais ordre, trop gros) : le pont répond INVALID_PAYLOAD. */
    public static final class ExportException extends RuntimeException {
        public ExportException(String message) { super(message); }
    }

    private record Pending(Path file, int next, long bytes, long touched) {}

    private final Path tmpDir;
    private final Supplier<FfmpegTools> tools;
    private final Map<String, Pending> pending = new ConcurrentHashMap<>();
    private final ExecutorService worker = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "basketverse-video-export");
        t.setDaemon(true);
        return t;
    });

    public VideoExportService(Path tmpDir, Supplier<FfmpegTools> tools) {
        this.tmpDir = tmpDir;
        this.tools = tools;
    }

    /** Ajoute un morceau ; renvoie le nombre de morceaux reçus. Les morceaux doivent arriver dans l'ordre. */
    public synchronized int append(String exportId, int index, byte[] bytes, long now) throws IOException {
        purgeIdle(now);
        Pending p = pending.get(exportId);
        if (p == null) {
            if (index != 0) throw new ExportException("Morceau inattendu");
            Files.createDirectories(tmpDir);
            p = new Pending(Files.createTempFile(tmpDir, "export-", ".webm"), 0, 0, now);
        }
        if (index != p.next()) throw new ExportException("Morceau inattendu");
        if (p.bytes() + bytes.length > MAX_BYTES) {
            discard(exportId);
            throw new ExportException("Export trop volumineux");
        }
        try (OutputStream out = Files.newOutputStream(p.file(), StandardOpenOption.APPEND)) {
            out.write(bytes);
        }
        Pending next = new Pending(p.file(), p.next() + 1, p.bytes() + bytes.length, now);
        pending.put(exportId, next);
        return next.next();
    }

    /** Retire le fichier assemblé (après le dernier morceau). */
    public synchronized Path take(String exportId) {
        Pending p = pending.remove(exportId);
        if (p == null) throw new ExportException("Export inconnu");
        return p.file();
    }

    public synchronized void discard(String exportId) {
        Pending p = pending.remove(exportId);
        if (p != null) deleteQuietly(p.file());
    }

    synchronized void purgeIdle(long now) {
        for (String id : Set.copyOf(pending.keySet())) {
            Pending p = pending.get(id);
            if (p != null && now - p.touched() > IDLE_MS) discard(id);
        }
    }

    int pendingCount() { return pending.size(); }

    /** Enregistre le fichier assemblé à l'emplacement choisi, en WebM ou converti en MP4. */
    public CompletableFuture<Path> finish(Path webm, Path target, String format) {
        return CompletableFuture.supplyAsync(() -> {
            try {
                if ("webm".equals(format)) {
                    Files.move(webm, target, StandardCopyOption.REPLACE_EXISTING);
                    return target;
                }
                FfmpegTools t = tools.get();
                Path part = target.resolveSibling(target.getFileName() + ".part");
                List<String> encoders = new ArrayList<>();
                String preferred = t.mp4VideoEncoder();
                encoders.add(preferred);
                if (!preferred.equals("mpeg4")) encoders.add("mpeg4");
                String error = null;
                for (String enc : encoders) {
                    Process p = new ProcessBuilder(Transcode.mp4Command(t.ffmpeg(), webm, part, enc)).redirectErrorStream(true).start();
                    String log = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
                    if (!p.waitFor(60, TimeUnit.MINUTES)) { p.destroyForcibly(); error = "délai dépassé"; continue; }
                    if (p.exitValue() == 0 && Files.size(part) > 0) {
                        Files.move(part, target, StandardCopyOption.REPLACE_EXISTING);
                        return target;
                    }
                    error = log.lines().reduce((a, b) -> b).orElse("échec");
                    deleteQuietly(part);
                }
                throw new IllegalStateException("Conversion MP4 impossible : " + error);
            } catch (IOException e) {
                throw new IllegalStateException("Écriture impossible", e);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException("Conversion interrompue", e);
            } finally {
                deleteQuietly(webm);
            }
        }, worker);
    }

    private static void deleteQuietly(Path p) {
        try { Files.deleteIfExists(p); } catch (IOException ignored) { /* fichier temporaire */ }
    }

    @Override
    public void close() {
        worker.shutdownNow();
        for (String id : Set.copyOf(pending.keySet())) discard(id);
    }
}
