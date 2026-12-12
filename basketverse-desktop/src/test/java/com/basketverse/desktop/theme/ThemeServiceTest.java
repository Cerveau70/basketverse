package com.basketverse.desktop.theme;

import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** NF-10 : le thème JavaFX reprend exactement les jetons partagés avec React. */
class ThemeServiceTest {

    private final DesignTokens tokens = DesignTokens.load();
    private final ThemeService theme = new ThemeService(tokens, List.of("Arial", "Segoe UI"));

    @Test
    void lesJetonsPartagesSontCharges() {
        assertEquals("#ff7a00", tokens.brand().get("orange-500"));
        assertEquals("#0b0b0c", tokens.dark().get("background"));
        assertEquals("#a14c00", tokens.light().get("primary"));
        assertEquals(tokens.dark().keySet(), tokens.light().keySet(), "les deux thèmes définissent les mêmes jetons");
    }

    @Test
    void theme_sombre_mappe_les_variables_atlantafx() {
        String css = theme.css(ThemeService.Mode.DARK);
        assertTrue(css.contains("-color-bg-default: #0b0b0c;"));
        assertTrue(css.contains("-color-fg-default: #f5f5f5;"));
        assertTrue(css.contains("-color-accent-emphasis: #ff7a00;"));
        assertTrue(css.contains("-color-accent-subtle: #ff7a0026;"));
        assertTrue(css.contains("-color-danger-fg: #f87171;"));
        assertTrue(css.contains("-fx-font-family: \"Segoe UI\";"), "première police installée de la liste");
    }

    @Test
    void theme_clair_utilise_les_teintes_contrastees() {
        String css = theme.css(ThemeService.Mode.LIGHT);
        assertTrue(css.contains("-color-bg-default: #fafafa;"));
        assertTrue(css.contains("-color-accent-emphasis: #a14c00;"));
        assertTrue(css.contains("-color-success-fg: #137337;"));
    }

    @Test
    void feuille_en_data_url_et_police_de_repli() {
        String url = ThemeService.dataUrl(".root{}");
        assertTrue(url.startsWith("data:text/css;base64,"));
        assertEquals(".root{}", new String(Base64.getDecoder().decode(url.substring(21)), StandardCharsets.UTF_8));
        assertEquals("System", ThemeService.firstInstalled(List.of("Police inexistante"), List.of("Arial")));
        assertEquals(ThemeService.Mode.LIGHT, ThemeService.Mode.parse("LIGHT"));
        assertEquals(ThemeService.Mode.DARK, ThemeService.Mode.parse(null));
    }
}
