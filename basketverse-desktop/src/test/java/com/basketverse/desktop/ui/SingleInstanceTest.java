package com.basketverse.desktop.ui;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Path;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SingleInstanceTest {

    @Test
    void secondeInstanceRefuseeJusquALaFermeture(@TempDir Path dir) throws Exception {
        Path lock = dir.resolve("sub").resolve("basketverse.lock");
        Optional<SingleInstance> first = SingleInstance.acquire(lock);
        assertTrue(first.isPresent());
        assertFalse(SingleInstance.acquire(lock).isPresent());
        // Le détenteur est ce processus : il n'est pas signalé comme « autre instance ».
        assertTrue(SingleInstance.holder(lock).isEmpty());
        first.get().close();
        Optional<SingleInstance> again = SingleInstance.acquire(lock);
        assertTrue(again.isPresent());
        again.get().close();
    }
}
