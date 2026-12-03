package com.basketverse.desktop.theme;

import atlantafx.base.theme.PrimerDark;
import atlantafx.base.theme.PrimerLight;
import javafx.application.Application;
import javafx.scene.Scene;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.function.Consumer;

/**
 * Thème JavaFX (§12, NF-10) : base AtlantaFX Primer, dont les couleurs sont remplacées par les
 * jetons du design system. Menus, boîtes de dialogue et écran de démarrage ont ainsi exactement
 * les couleurs de l'interface React, en sombre comme en clair.
 */
public final class ThemeService {

    public enum Mode { DARK, LIGHT;
        public static Mode parse(String v) {
            return "light".equalsIgnoreCase(v) ? LIGHT : DARK;
        }
        public String id() {
            return this == DARK ? "dark" : "light";
        }
    }

    private final DesignTokens tokens;
    private final String fontFamily;
    private final List<Scene> scenes = new CopyOnWriteArrayList<>();
    private final List<Consumer<Mode>> listeners = new CopyOnWriteArrayList<>();
    private Mode mode = Mode.DARK;

    public ThemeService(DesignTokens tokens, Collection<String> installedFonts) {
        this.tokens = tokens;
        this.fontFamily = firstInstalled(tokens.sansFonts(), installedFonts);
    }

    public Mode mode() {
        return mode;
    }

    /** Applique le thème à toute l'application (doit être appelé sur le fil JavaFX). */
    public void apply(Mode next) {
        mode = Objects.requireNonNull(next);
        Application.setUserAgentStylesheet(next == Mode.DARK ? new PrimerDark().getUserAgentStylesheet() : new PrimerLight().getUserAgentStylesheet());
        String overrides = dataUrl(css(next));
        for (Scene s : scenes) restyle(s, overrides);
        listeners.forEach(l -> l.accept(next));
    }

    /** Scène suivie : ses feuilles de style sont remplacées à chaque changement de thème. */
    public void attach(Scene scene) {
        scenes.add(scene);
        restyle(scene, dataUrl(css(mode)));
    }

    public void onChange(Consumer<Mode> listener) {
        listeners.add(listener);
    }

    private static void restyle(Scene scene, String overrides) {
        List<String> sheets = new ArrayList<>();
        sheets.add(overrides);
        var component = ThemeService.class.getResource("/basketverse.css");
        if (component != null) sheets.add(component.toExternalForm());
        scene.getStylesheets().setAll(sheets);
    }

    /** Variables AtlantaFX et BASKETVERSE dérivées des jetons. Testé sans affichage. */
    public String css(Mode m) {
        Map<String, String> p = tokens.palette(m == Mode.DARK);
        String primary = p.get("primary");
        StringBuilder css = new StringBuilder(".root {\n");
        decl(css, "-color-bg-default", p.get("background"));
        decl(css, "-color-bg-subtle", p.get("card"));
        decl(css, "-color-bg-inset", p.get("muted"));
        decl(css, "-color-bg-overlay", p.get("popover"));
        decl(css, "-color-fg-default", p.get("foreground"));
        decl(css, "-color-fg-muted", p.get("muted-foreground"));
        decl(css, "-color-fg-subtle", p.get("muted-foreground"));
        decl(css, "-color-fg-emphasis", p.get("primary-foreground"));
        decl(css, "-color-border-default", p.get("border"));
        decl(css, "-color-border-muted", p.get("border"));
        decl(css, "-color-border-subtle", p.get("input"));
        decl(css, "-color-accent-fg", primary);
        decl(css, "-color-accent-emphasis", primary);
        decl(css, "-color-accent-muted", alpha(primary, 0x66));
        decl(css, "-color-accent-subtle", alpha(primary, 0x26));
        decl(css, "-color-success-fg", p.get("success"));
        decl(css, "-color-success-emphasis", p.get("success"));
        decl(css, "-color-warning-fg", p.get("warning"));
        decl(css, "-color-warning-emphasis", p.get("warning"));
        decl(css, "-color-danger-fg", p.get("destructive"));
        decl(css, "-color-danger-emphasis", p.get("destructive"));
        decl(css, "-bv-sidebar", p.get("sidebar"));
        decl(css, "-bv-orange", tokens.brand().get("orange-500"));
        decl(css, "-bv-radius", tokens.radius() + "px");
        css.append("  -fx-font-family: \"").append(fontFamily).append("\";\n");
        css.append("  -fx-accent: ").append(primary).append(";\n");
        css.append("  -fx-focus-color: ").append(primary).append(";\n");
        css.append("}\n");
        return css.toString();
    }

    private static void decl(StringBuilder css, String name, String value) {
        if (value != null) css.append("  ").append(name).append(": ").append(value).append(";\n");
    }

    static String alpha(String hex, int a) {
        return hex.length() == 7 ? hex + String.format("%02x", a) : hex;
    }

    static String dataUrl(String css) {
        return "data:text/css;base64," + Base64.getEncoder().encodeToString(css.getBytes(StandardCharsets.UTF_8));
    }

    static String firstInstalled(List<String> wanted, Collection<String> installed) {
        for (String w : wanted) {
            if (installed.stream().anyMatch(f -> f.equalsIgnoreCase(w))) return w;
        }
        return "System";
    }
}
