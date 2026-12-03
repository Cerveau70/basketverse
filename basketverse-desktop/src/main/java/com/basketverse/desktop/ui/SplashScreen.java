package com.basketverse.desktop.ui;

import com.basketverse.desktop.theme.ThemeService;
import javafx.animation.FadeTransition;
import javafx.application.Platform;
import javafx.geometry.Pos;
import javafx.scene.Scene;
import javafx.scene.control.Label;
import javafx.scene.control.ProgressBar;
import javafx.scene.layout.HBox;
import javafx.scene.layout.VBox;
import javafx.scene.paint.Color;
import javafx.scene.shape.Circle;
import javafx.stage.Stage;
import javafx.stage.StageStyle;
import javafx.util.Duration;
import me.friwi.jcefmaven.EnumProgress;

import java.util.Locale;

/**
 * Écran de démarrage pendant l'initialisation de Chromium : au premier lancement, jcefmaven
 * télécharge environ 100 Mo ; l'utilisateur voit la progression au lieu d'une fenêtre figée.
 */
public final class SplashScreen {

    private final Stage stage = new Stage(StageStyle.TRANSPARENT);
    private final ProgressBar progress = new ProgressBar(ProgressBar.INDETERMINATE_PROGRESS);
    private final Label status = new Label("Démarrage…");
    private final VBox root;

    public SplashScreen(ThemeService theme, String version) {
        Circle ball = new Circle(14);
        ball.getStyleClass().add("ball");
        Label brand = new Label("BASKETVERSE");
        brand.getStyleClass().add("brand");
        HBox title = new HBox(12, ball, brand);
        title.setAlignment(Pos.CENTER_LEFT);
        Label tagline = new Label("Coaching, analyse vidéo et auto-entraînement · version " + version);
        tagline.getStyleClass().add("tagline");
        progress.setPrefWidth(420);
        status.getStyleClass().add("status");
        root = new VBox(title, tagline, progress, status);
        root.getStyleClass().add("splash");

        Scene scene = new Scene(root);
        scene.setFill(Color.TRANSPARENT);
        theme.attach(scene);
        stage.setScene(scene);
        stage.setTitle("BASKETVERSE");
    }

    public Stage stage() {
        return stage;
    }

    public void show() {
        stage.show();
        stage.centerOnScreen();
    }

    /** Appelé par jcefmaven depuis un fil quelconque. */
    public void onProgress(EnumProgress state, float percent) {
        String text = switch (state) {
            case LOCATING -> "Recherche de Chromium embarqué…";
            case DOWNLOADING -> percent >= 0
                    ? String.format(Locale.FRANCE, "Téléchargement de Chromium (premier lancement) : %.0f %%", percent)
                    : "Téléchargement de Chromium (premier lancement)…";
            case EXTRACTING -> "Décompression de Chromium…";
            case INSTALL -> "Installation de Chromium…";
            case INITIALIZING -> "Démarrage de Chromium…";
            case INITIALIZED -> "Ouverture de l'application…";
        };
        double value = state == EnumProgress.DOWNLOADING && percent >= 0 ? percent / 100.0 : ProgressBar.INDETERMINATE_PROGRESS;
        Platform.runLater(() -> {
            status.setText(text);
            progress.setProgress(value);
        });
    }

    /** Message d'erreur lisible plutôt qu'une fermeture silencieuse. */
    public void fail(String message) {
        Platform.runLater(() -> {
            progress.setProgress(0);
            status.setText(message);
            status.getStyleClass().add("error");
            status.setMaxWidth(420);
        });
    }

    public void close(boolean animate) {
        if (!animate) {
            stage.close();
            return;
        }
        FadeTransition fade = new FadeTransition(Duration.millis(220), root);
        fade.setToValue(0);
        fade.setOnFinished(e -> stage.close());
        fade.play();
    }
}
