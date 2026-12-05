package com.basketverse.desktop.ui;

import javafx.scene.control.CheckMenuItem;
import javafx.scene.control.Menu;
import javafx.scene.control.MenuBar;
import javafx.scene.control.MenuItem;
import javafx.scene.control.SeparatorMenuItem;
import javafx.scene.input.KeyCombination;

import java.util.List;

/**
 * Menus natifs (§12, NF-10). Les actions métier restent dans React : JavaFX ne fait que relayer
 * des raccourcis (system.event) ; le thème et les animations passent par les préférences partagées.
 */
public final class AppMenus {

    /** Destinations du menu « Aller à » — mêmes routes que basketverse-web/src/app/navigation.ts. */
    public record Destination(String label, String route, String accelerator) {}

    public static final List<Destination> DESTINATIONS = List.of(
            new Destination("Tableau de bord", "/", "Shortcut+1"),
            new Destination("Effectif", "/effectif", "Shortcut+2"),
            new Destination("Tableau tactique", "/tactique", "Shortcut+3"),
            new Destination("Systèmes de jeu", "/bibliotheque", "Shortcut+4"),
            new Destination("Analyse vidéo", "/video", "Shortcut+5"),
            new Destination("Entraînements", "/entrainements", "Shortcut+6"),
            new Destination("Matchs", "/matchs", "Shortcut+7"),
            new Destination("Rotations", "/rotations", "Shortcut+8"),
            new Destination("Suivi des joueurs", "/suivi", "Shortcut+9"),
            new Destination("Paramètres", "/parametres", "Shortcut+Comma"));

    /** Actions fournies par l'application. */
    public interface Actions {
        void shortcut(String name);
        void setDarkTheme(boolean dark);
        void setReducedMotion(boolean reduced);
        void toggleFullScreen();
        void reload();
        void about();
        /** Ouvre le dossier des journaux (vérification du rejet journalisé, R-07). */
        void openLogs();
        void quit();
    }

    private final CheckMenuItem darkTheme = new CheckMenuItem("Thème sombre");
    private final CheckMenuItem reducedMotion = new CheckMenuItem("Réduire les animations");
    private final MenuBar bar;

    public AppMenus(Actions a, boolean devTools) {
        Menu file = new Menu("Fichier", null,
                item("Importer une vidéo…", "Shortcut+O", () -> a.shortcut("import-video")),
                new SeparatorMenuItem(),
                item("Exporter en image (PNG)…", "Shortcut+E", () -> a.shortcut("export-png")),
                item("Exporter en PDF…", "Shortcut+Shift+E", () -> a.shortcut("export-pdf")),
                new SeparatorMenuItem(),
                item("Quitter", "Shortcut+Q", a::quit));

        darkTheme.setOnAction(e -> a.setDarkTheme(darkTheme.isSelected()));
        darkTheme.setAccelerator(KeyCombination.keyCombination("Shortcut+Shift+L"));
        reducedMotion.setOnAction(e -> a.setReducedMotion(reducedMotion.isSelected()));
        Menu view = new Menu("Affichage", null, darkTheme, reducedMotion, new SeparatorMenuItem(),
                item("Plein écran", "F11", a::toggleFullScreen));
        if (devTools) view.getItems().addAll(new SeparatorMenuItem(), item("Recharger l'interface", "Shortcut+R", a::reload));

        // Lecteur vidéo : J / K / L (image précédente, lecture, image suivante) avec Ctrl, pour ne pas
        // gêner la saisie de texte ; relayés à React qui les applique au lecteur affiché (§12).
        Menu video = new Menu("Vidéo", null,
                item("Lecture / pause", "Shortcut+K", () -> a.shortcut("video-play-pause")),
                item("Image précédente", "Shortcut+J", () -> a.shortcut("video-prev-frame")),
                item("Image suivante", "Shortcut+L", () -> a.shortcut("video-next-frame")),
                new SeparatorMenuItem(),
                item("Ralentir", "Shortcut+Shift+J", () -> a.shortcut("video-slower")),
                item("Accélérer", "Shortcut+Shift+K", () -> a.shortcut("video-faster")),
                new SeparatorMenuItem(),
                item("Plan général", "Shortcut+0", () -> a.shortcut("video-reset-zoom")));

        Menu go = new Menu("Aller à");
        for (Destination d : DESTINATIONS) go.getItems().add(item(d.label(), d.accelerator(), () -> a.shortcut("navigate:" + d.route())));

        MenuItem tour = new MenuItem("Visite guidée (phase 7)");
        tour.setDisable(true);
        Menu help = new Menu("Aide", null, tour, new SeparatorMenuItem(),
                item("Ouvrir le dossier des journaux", null, a::openLogs), item("À propos de BASKETVERSE", null, a::about));

        bar = new MenuBar(file, view, video, go, help);
        bar.setUseSystemMenuBar(true); // barre de menus native sous macOS
    }

    public MenuBar bar() {
        return bar;
    }

    /** Reflète l'état courant (changé depuis React ou les menus). */
    public void sync(boolean dark, boolean reduced) {
        darkTheme.setSelected(dark);
        reducedMotion.setSelected(reduced);
    }

    private static MenuItem item(String label, String accelerator, Runnable action) {
        MenuItem m = new MenuItem(label);
        if (accelerator != null) m.setAccelerator(KeyCombination.keyCombination(accelerator));
        m.setOnAction(e -> action.run());
        return m;
    }

}
