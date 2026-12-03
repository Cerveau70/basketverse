package com.basketverse.backend.system;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

@SpringBootTest
class HealthControllerTest {

    @Autowired
    private HealthController controller;

    @Test
    void leContexteDemarreEtLeServiceEstDisponible() {
        HealthController.Health h = controller.health();
        assertEquals("UP", h.status());
        assertFalse(h.version().isBlank());
    }
}
