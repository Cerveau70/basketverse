package com.basketverse.desktop.ui;

import javafx.geometry.Rectangle2D;
import javafx.stage.Stage;

import java.util.List;
import java.util.prefs.Preferences;

/** Taille et position de la fenêtre principale, restaurées au lancement suivant. */
public record WindowState(double x, double y, double width, double height, boolean maximized) {

    public static final double MIN_WIDTH = 1024;
    public static final double MIN_HEIGHT = 700;

    /**
     * Garantit une fenêtre visible : si l'écran d'origine a disparu (écran externe débranché),
     * la fenêtre est recentrée sur l'écran principal. Pur, donc testable sans affichage.
     */
    public WindowState fitOn(List<Rectangle2D> screens, Rectangle2D primary) {
        double w = Math.max(MIN_WIDTH, Math.min(width, primary.getWidth()));
        double h = Math.max(MIN_HEIGHT, Math.min(height, primary.getHeight()));
        boolean visible = screens.stream().anyMatch(s -> s.intersects(x + 40, y + 10, Math.max(1, w - 80), 40));
        if (visible) return new WindowState(x, y, w, h, maximized);
        return new WindowState(primary.getMinX() + (primary.getWidth() - w) / 2, primary.getMinY() + (primary.getHeight() - h) / 2, w, h, maximized);
    }

    public static WindowState load(Preferences p, Rectangle2D primary) {
        double w = p.getDouble("w", Math.min(1440, primary.getWidth() * 0.9));
        double h = p.getDouble("h", Math.min(900, primary.getHeight() * 0.9));
        double x = p.getDouble("x", primary.getMinX() + (primary.getWidth() - w) / 2);
        double y = p.getDouble("y", primary.getMinY() + (primary.getHeight() - h) / 2);
        return new WindowState(x, y, w, h, p.getBoolean("maximized", false));
    }

    public void save(Preferences p) {
        p.putDouble("x", x);
        p.putDouble("y", y);
        p.putDouble("w", width);
        p.putDouble("h", height);
        p.putBoolean("maximized", maximized);
    }

    public void applyTo(Stage stage) {
        stage.setX(x);
        stage.setY(y);
        stage.setWidth(width);
        stage.setHeight(height);
        stage.setMaximized(maximized);
    }

    /** Hors plein écran et maximisation, on garde la dernière géométrie « normale ». */
    public static WindowState of(Stage stage, WindowState previous) {
        if (stage.isMaximized() || stage.isFullScreen()) {
            return new WindowState(previous.x, previous.y, previous.width, previous.height, stage.isMaximized());
        }
        return new WindowState(stage.getX(), stage.getY(), stage.getWidth(), stage.getHeight(), false);
    }
}
