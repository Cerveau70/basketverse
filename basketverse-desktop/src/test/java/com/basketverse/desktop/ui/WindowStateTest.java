package com.basketverse.desktop.ui;

import javafx.geometry.Rectangle2D;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class WindowStateTest {

    private final Rectangle2D primary = new Rectangle2D(0, 0, 1920, 1040);
    private final Rectangle2D external = new Rectangle2D(1920, 0, 2560, 1400);

    @Test
    void une_fenetre_visible_garde_sa_position() {
        WindowState s = new WindowState(100, 80, 1400, 900, false).fitOn(List.of(primary), primary);
        assertEquals(100, s.x());
        assertEquals(80, s.y());
    }

    @Test
    void ecran_externe_debranche_recentre_sur_l_ecran_principal() {
        WindowState onExternal = new WindowState(2500, 200, 1400, 900, true);
        assertEquals(2500, onExternal.fitOn(List.of(primary, external), primary).x(), "écran présent : inchangé");
        WindowState s = onExternal.fitOn(List.of(primary), primary);
        assertTrue(s.x() >= 0 && s.x() + s.width() <= 1920);
        assertTrue(s.maximized());
    }

    @Test
    void taille_minimale_et_maximale_respectees() {
        WindowState tiny = new WindowState(0, 0, 300, 200, false).fitOn(List.of(primary), primary);
        assertEquals(WindowState.MIN_WIDTH, tiny.width());
        assertEquals(WindowState.MIN_HEIGHT, tiny.height());
        WindowState huge = new WindowState(0, 0, 5000, 3000, false).fitOn(List.of(primary), primary);
        assertEquals(1920, huge.width());
        assertEquals(1040, huge.height());
    }

    @Test
    void une_fenetre_qui_deborde_a_droite_est_ramenee_dans_l_ecran() {
        WindowState s = new WindowState(300, 60, 1867, 1000, false).fitOn(List.of(primary), primary);
        assertTrue(s.x() + s.width() <= 1920, "bord droit visible");
        assertTrue(s.y() + s.height() <= 1040, "bord bas visible");
        assertEquals(1867, s.width());
    }
}
