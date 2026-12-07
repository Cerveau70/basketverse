package com.basketverse.desktop.ui;

import java.io.IOException;
import java.nio.channels.FileChannel;
import java.nio.channels.FileLock;
import java.nio.channels.OverlappingFileLockException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Duration;
import java.util.Optional;
import java.util.OptionalLong;

/**
 * Une seule instance de l'application par utilisateur : Chromium refuse de démarrer sur un profil
 * déjà utilisé (« ContentMainRun failed with exit code 21 ») et la fenêtre resterait blanche.
 * Le verrou est libéré par le système à la fin du processus, même après un arrêt brutal.
 *
 * <p>Le numéro du processus détenteur est écrit à côté ({@code .pid}) : si l'autre instance est
 * invisible ou bloquée, l'utilisateur peut la fermer depuis le message d'avertissement.</p>
 */
public final class SingleInstance implements AutoCloseable {

    private final FileChannel channel;
    private final FileLock lock;

    private SingleInstance(FileChannel channel, FileLock lock) {
        this.channel = channel;
        this.lock = lock;
    }

    /** Verrou obtenu, ou vide si une autre instance tourne déjà. */
    public static Optional<SingleInstance> acquire(Path lockFile) throws IOException {
        Files.createDirectories(lockFile.getParent());
        FileChannel ch = FileChannel.open(lockFile, StandardOpenOption.CREATE, StandardOpenOption.WRITE);
        try {
            FileLock l = ch.tryLock();
            if (l != null) {
                Files.writeString(pidFile(lockFile), Long.toString(ProcessHandle.current().pid()), StandardCharsets.US_ASCII);
                return Optional.of(new SingleInstance(ch, l));
            }
        } catch (OverlappingFileLockException e) {
            // verrou déjà tenu par ce même processus
        }
        ch.close();
        return Optional.empty();
    }

    /** Processus qui détient le verrou, s'il est connu et encore actif. */
    public static OptionalLong holder(Path lockFile) {
        try {
            long pid = Long.parseLong(Files.readString(pidFile(lockFile), StandardCharsets.US_ASCII).trim());
            if (pid != ProcessHandle.current().pid() && ProcessHandle.of(pid).map(ProcessHandle::isAlive).orElse(false)) {
                return OptionalLong.of(pid);
            }
        } catch (IOException | NumberFormatException ignored) {
            // inconnu
        }
        return OptionalLong.empty();
    }

    /**
     * Arrête l'autre instance (et ses processus Chromium) puis reprend le verrou.
     * Vide si le verrou n'a pas pu être obtenu dans le délai.
     */
    public static Optional<SingleInstance> takeOver(Path lockFile, Path chromiumDir, Duration timeout) throws IOException, InterruptedException {
        OptionalLong pid = holder(lockFile);
        if (pid.isPresent()) {
            ProcessHandle.of(pid.getAsLong()).ifPresent(SingleInstance::stopTree);
        } else {
            // Ancienne version sans fichier .pid : l'instance est le parent des processus Chromium de BASKETVERSE.
            Path dir = chromiumDir.toAbsolutePath().normalize();
            long self = ProcessHandle.current().pid();
            ProcessHandle.allProcesses()
                    .filter(p -> p.info().command().map(c -> safeStartsWith(c, dir)).orElse(false))
                    .forEach(helper -> {
                        helper.parent().filter(parent -> parent.pid() != self
                                        && parent.info().command().map(c -> !safeStartsWith(c, dir)).orElse(true))
                                .ifPresent(SingleInstance::stopTree);
                        helper.destroyForcibly();
                    });
        }
        long end = System.nanoTime() + timeout.toNanos();
        do {
            Optional<SingleInstance> lock = acquire(lockFile);
            if (lock.isPresent()) return lock;
            Thread.sleep(200);
        } while (System.nanoTime() < end);
        return Optional.empty();
    }

    private static void stopTree(ProcessHandle p) {
        p.descendants().forEach(ProcessHandle::destroyForcibly);
        p.destroyForcibly();
    }

    private static boolean safeStartsWith(String command, Path dir) {
        try {
            return Path.of(command).toAbsolutePath().normalize().startsWith(dir);
        } catch (RuntimeException e) {
            return false;
        }
    }

    private static Path pidFile(Path lockFile) {
        return lockFile.resolveSibling(lockFile.getFileName() + ".pid");
    }

    @Override
    public void close() throws IOException {
        lock.release();
        channel.close();
    }
}
