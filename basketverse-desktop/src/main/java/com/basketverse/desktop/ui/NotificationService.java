package com.basketverse.desktop.ui;

import javafx.animation.PauseTransition;
import javafx.application.Platform;
import javafx.geometry.Rectangle2D;
import javafx.scene.control.Label;
import javafx.scene.layout.VBox;
import javafx.stage.Popup;
import javafx.stage.Screen;
import javafx.stage.Stage;
import javafx.util.Duration;

import javax.imageio.ImageIO;
import java.awt.EventQueue;
import java.awt.SystemTray;
import java.awt.TrayIcon;
import java.io.InputStream;
import java.lang.System.Logger;
import java.lang.System.Logger.Level;
import java.util.Locale;
import java.util.UUID;
import java.util.function.Consumer;
import java.util.function.Supplier;

/**
 * Notifications (notify.show, phase 5).
 *
 * <ul>
 *   <li>Windows et Linux : notification du système (zone de notification), même fenêtre réduite ;</li>
 *   <li>macOS, ou zone de notification indisponible : bandeau JavaFX en bas à droite de l'écran,
 *       aux couleurs du design system (classe CSS {@code bv-toast}).</li>
 * </ul>
 * Un clic sur la notification ramène la fenêtre au premier plan et envoie {@code notify.clicked}.
 */
public final class NotificationService implements AutoCloseable {

    private static final Logger LOG = System.getLogger("basketverse.notify");
    private static final Duration TOAST_DURATION = Duration.seconds(6);

    private final Supplier<Stage> stage;
    private final Consumer<String> onClicked;
    /** Déterminé au premier affichage : AWT n'est jamais initialisé au démarrage (Chromium en cours de création). */
    private Boolean useTray;
    private TrayIcon tray;
    private volatile String lastTrayId;

    public NotificationService(Supplier<Stage> stage, Consumer<String> onClicked) {
        this.stage = stage;
        this.onClicked = onClicked;
    }

    private static boolean trayAvailable() {
        String os = System.getProperty("os.name", "").toLowerCase(Locale.ROOT);
        try {
            return !os.contains("mac") && SystemTray.isSupported();
        } catch (Throwable t) {
            return false;
        }
    }

    /** Correspondance niveau du contrat → type de message système. */
    static TrayIcon.MessageType trayType(String level) {
        return switch (level) {
            case "warning" -> TrayIcon.MessageType.WARNING;
            case "error" -> TrayIcon.MessageType.ERROR;
            default -> TrayIcon.MessageType.INFO;
        };
    }

    /** À appeler sur le fil JavaFX. */
    public String show(String title, String body, String level) {
        String id = UUID.randomUUID().toString();
        if (useTray == null) useTray = trayAvailable();
        if (useTray && showInTray(id, title, body, level)) return id;
        showToast(id, title, body, level);
        return id;
    }

    private boolean showInTray(String id, String title, String body, String level) {
        try {
            lastTrayId = id;
            EventQueue.invokeLater(() -> {
                try {
                    ensureTray();
                    tray.displayMessage(title, body, trayType(level));
                } catch (Exception e) {
                    LOG.log(Level.WARNING, "Notification système impossible : " + e.getMessage());
                }
            });
            return true;
        } catch (Throwable t) {
            return false;
        }
    }

    private void ensureTray() throws Exception {
        if (tray != null) return;
        java.awt.Image icon;
        try (InputStream in = NotificationService.class.getResourceAsStream("/icons/basketverse-32.png")) {
            icon = in == null ? new java.awt.image.BufferedImage(16, 16, java.awt.image.BufferedImage.TYPE_INT_ARGB) : ImageIO.read(in);
        }
        tray = new TrayIcon(icon, "BASKETVERSE");
        tray.setImageAutoSize(true);
        // Clic sur la bulle (Windows) ou sur l'icône : retour à l'application.
        tray.addActionListener(e -> clicked(lastTrayId));
        SystemTray.getSystemTray().add(tray);
    }

    private void showToast(String id, String title, String body, String level) {
        Stage owner = stage.get();
        if (owner == null) return;
        Label t = new Label(title);
        t.getStyleClass().add("bv-toast__title");
        Label b = new Label(body);
        b.setWrapText(true);
        b.getStyleClass().add("bv-toast__body");
        VBox box = new VBox(4, t, b);
        box.getStyleClass().addAll("bv-toast", "bv-toast--" + level);
        box.setMaxWidth(360);
        box.setPrefWidth(360);
        box.getStylesheets().setAll(owner.getScene().getStylesheets());
        Popup popup = new Popup();
        popup.getContent().add(box);
        popup.setAutoHide(false);
        box.setOnMouseClicked(e -> {
            popup.hide();
            clicked(id);
        });
        Rectangle2D screen = Screen.getScreensForRectangle(owner.getX(), owner.getY(), owner.getWidth(), owner.getHeight())
                .stream().findFirst().orElse(Screen.getPrimary()).getVisualBounds();
        popup.show(owner, screen.getMaxX() - 380, screen.getMaxY() - 120);
        popup.setY(screen.getMaxY() - popup.getHeight() - 20);
        PauseTransition hide = new PauseTransition(TOAST_DURATION);
        hide.setOnFinished(e -> popup.hide());
        hide.play();
    }

    private void clicked(String id) {
        if (id == null) return;
        Platform.runLater(() -> {
            Stage s = stage.get();
            if (s != null) {
                s.setIconified(false);
                s.show();
                s.toFront();
                s.requestFocus();
            }
            onClicked.accept(id);
        });
    }

    @Override
    public void close() {
        if (tray == null) return;
        TrayIcon t = tray;
        EventQueue.invokeLater(() -> SystemTray.getSystemTray().remove(t));
    }
}
