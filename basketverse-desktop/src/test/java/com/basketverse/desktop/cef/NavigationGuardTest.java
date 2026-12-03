package com.basketverse.desktop.cef;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** §8.2 : chargement limité à l'origine de l'application ; liens externes vers le navigateur du système. */
class NavigationGuardTest {

    private final NavigationGuard guard = new NavigationGuard("http://127.0.0.1:5000/", url -> { });

    @Test
    void seule_l_origine_de_l_application_est_chargee() {
        assertTrue(guard.isAllowed("http://127.0.0.1:5000/"));
        assertTrue(guard.isAllowed("http://127.0.0.1:5000/#/effectif"));
        assertFalse(guard.isAllowed("http://127.0.0.1:5000.evil.example/"));
        assertFalse(guard.isAllowed("http://127.0.0.1:50001/"));
        assertFalse(guard.isAllowed("https://example.com/"));
        assertFalse(guard.isAllowed("file:///C:/Windows/win.ini"));
        assertFalse(guard.isAllowed(null));
    }

    @Test
    void seuls_les_liens_web_partent_vers_le_navigateur_du_systeme() {
        assertTrue(NavigationGuard.isExternalWebLink("https://docs.basketverse.example/guide"));
        assertFalse(NavigationGuard.isExternalWebLink("file:///etc/passwd"));
        assertFalse(NavigationGuard.isExternalWebLink("javascript:alert(1)"));
        assertFalse(NavigationGuard.isExternalWebLink("https://a.example/\nB"));
        assertFalse(NavigationGuard.isExternalWebLink(null));
    }
}
