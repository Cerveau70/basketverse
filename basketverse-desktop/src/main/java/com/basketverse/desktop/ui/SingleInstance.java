package com.basketverse.desktop.ui;

import java.io.IOException;
import java.nio.channels.FileChannel;
import java.nio.channels.FileLock;
import java.nio.channels.OverlappingFileLockException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.Optional;

/**
 * Une seule instance de l'application par utilisateur : Chromium refuse de démarrer sur un profil
 * déjà utilisé (« ContentMainRun failed with exit code 21 ») et la fenêtre resterait blanche.
 * Le verrou est libéré par le système à la fin du processus, même après un arrêt brutal.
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
            if (l != null) return Optional.of(new SingleInstance(ch, l));
        } catch (OverlappingFileLockException e) {
            // verrou déjà tenu par ce même processus
        }
        ch.close();
        return Optional.empty();
    }

    @Override
    public void close() throws IOException {
        lock.release();
        channel.close();
    }
}
