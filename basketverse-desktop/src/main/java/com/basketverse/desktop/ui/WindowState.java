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
     * Garantit une fenêtre entièrement visible : elle est ramenée dans l'écran qui la contient le plus
     * (sans déborder à droite ni en bas, et pas plus grande que cet écran) ; si l'écran d'origine a disparu
     * (écran externe débranché), elle est recentrée sur l'écran principal. Pur, donc testable sans affichage.
     */
    public WindowState fitOn(List<Rectangle2D> screens, Rectangle2D primary) {
        Rectangle2D screen = null;
        double best = 0;
        for (Rectangle2D s : screens) {
            double ix = Math.min(x + width, s.getMaxX()) - Math.max(x, s.getMinX());
            double iy = Math.min(y + height, s.getMaxY()) - Math.max(y, s.getMinY());
            double area = ix > 0 && iy > 0 ? ix * iy : 0;
            if (area > best) { best = area; screen = s; }
        }
        boolean centre = screen == null;
        if (centre) screen = primary;
        double w = Math.min(Math.max(MIN_WIDTH, width), screen.getWidth());
        double h = Math.min(Math.max(MIN_HEIGHT, height), screen.getHeight());
        if (centre) {
            return new WindowState(screen.getMinX() + (screen.getWidth() - w) / 2, screen.getMinY() + (screen.getHeight() - h) / 2, w, h, maximized);
        }
        double nx = Math.max(screen.getMinX(), Math.min(x, screen.getMaxX() - w));
        double ny = Math.max(screen.getMinY(), Math.min(y, screen.getMaxY() - h));
        return new WindowState(nx, ny, w, h, maximized);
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
