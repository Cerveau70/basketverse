package com.basketverse.desktop;

import com.basketverse.desktop.bridge.AppPreferences;
import com.basketverse.desktop.bridge.BridgeAuditLog;
import com.basketverse.desktop.bridge.BridgeDispatcher;
import com.basketverse.desktop.bridge.BridgeSchemaValidator;
import com.basketverse.desktop.cef.BrowserDiagnostics;
import com.basketverse.desktop.media.FfmpegTools;
import com.basketverse.desktop.media.VideoImportService;
import com.basketverse.desktop.ui.NotificationService;
import com.basketverse.desktop.ui.SingleInstance;
import com.basketverse.desktop.bridge.NativeCommands;
import com.basketverse.desktop.cef.BridgeRouter;
import com.basketverse.desktop.cef.CefBootstrap;
import com.basketverse.desktop.cef.FxBrowserView;
import com.basketverse.desktop.cef.NavigationGuard;
import com.basketverse.desktop.server.LocalAppServer;
import com.basketverse.desktop.theme.DesignTokens;
import com.basketverse.desktop.theme.ThemeService;
import com.basketverse.desktop.ui.AppMenus;
import com.basketverse.desktop.ui.SplashScreen;
import com.basketverse.desktop.ui.WindowState;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.BooleanNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.fasterxml.jackson.databind.node.TextNode;
import javafx.animation.AnimationTimer;
import javafx.application.Application;
import javafx.application.Platform;
import javafx.geometry.Rectangle2D;
import javafx.scene.Scene;
import javafx.scene.control.Alert;
import javafx.scene.control.ButtonBar;
import javafx.scene.control.ButtonType;
import javafx.scene.control.Label;
import javafx.scene.image.Image;
import javafx.scene.layout.BorderPane;
import javafx.scene.layout.HBox;
import javafx.scene.text.Font;
import javafx.stage.Screen;
import javafx.stage.Stage;
import org.cef.CefApp;
import org.cef.CefClient;
import org.cef.browser.FxOsrBrowser;

import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.prefs.Preferences;

/**
 * Conteneur desktop (§7.4) :
 * 1. JavaFX démarre (thème et écran d'accueil immédiats) ;
 * 2. Chromium embarqué est initialisé en arrière-plan (téléchargé au premier lancement) ;
 * 3. le frontend React est chargé (build local servi en 127.0.0.1, ou serveur Vite avec -Dbasketverse.devUrl) ;
 * 4–5. l'utilisateur interagit avec React, qui demande les fonctions natives via le pont ;
 * 6. les données transitent vers Spring Boot par le relais /api du serveur local.
 */
public final class BasketverseApp extends Application implements AppMenus.Actions {

    public static final String VERSION = "0.1.0";

    private final ObjectMapper json = new ObjectMapper();
    private final AppPreferences prefs = AppPreferences.user();
    /** Journal du pont : ~/.basketverse/logs/bridge-AAAA-MM-JJ.log (R-07). */
    private final BridgeAuditLog bridgeAudit = new BridgeAuditLog(
            Path.of(System.getProperty("user.home"), ".basketverse", "logs"));
    private final BridgeSchemaValidator bridgeSchema = BridgeSchemaValidator.fromClasspath();
    private NotificationService notifications;
    private SingleInstance instanceLock;
    private VideoImportService videos;
    private final Preferences windowPrefs = Preferences.userRoot().node("basketverse/window");

    private ThemeService theme;
    private Stage stage;
    private AppMenus menus;
    private CefApp cefApp;
    private CefClient client;
    private FxOsrBrowser browser;
    private LocalAppServer server;
    private WindowState windowState;
    private boolean devTools;

    @Override
    public void start(Stage primary) throws Exception {
        this.stage = primary;
        devTools = Boolean.getBoolean("basketverse.devTools");

        // Une seule instance : une deuxième fenêtre n'obtiendrait pas le profil Chromium et resterait blanche.
        Path lockFile = Path.of(System.getProperty("user.home"), ".basketverse", "basketverse.lock");
        Optional<SingleInstance> lock = SingleInstance.acquire(lockFile);
        if (lock.isEmpty()) {
            System.getLogger("basketverse").log(System.Logger.Level.WARNING,
                    "BASKETVERSE est déjà ouvert (processus " + SingleInstance.holder(lockFile) + ").");
            ButtonType replace = new ButtonType("Fermer l'autre et ouvrir celle-ci", ButtonBar.ButtonData.OK_DONE);
            ButtonType cancel = new ButtonType("Annuler", ButtonBar.ButtonData.CANCEL_CLOSE);
            Alert alert = new Alert(Alert.AlertType.CONFIRMATION,
                    "Une autre fenêtre BASKETVERSE est ouverte, ou une session précédente ne s'est pas terminée correctement.\n\n"
                            + "Vous pouvez la fermer et ouvrir celle-ci (les modifications non enregistrées de l'autre fenêtre seront perdues).",
                    replace, cancel);
            alert.setHeaderText("Application déjà ouverte");
            alert.setTitle("BASKETVERSE");
            // Au premier plan : sinon le message peut rester caché derrière la fenêtre déjà ouverte.
            alert.initModality(javafx.stage.Modality.APPLICATION_MODAL);
            alert.setOnShown(e -> ((Stage) alert.getDialogPane().getScene().getWindow()).setAlwaysOnTop(true));
            if (alert.showAndWait().orElse(cancel) == replace) {
                lock = SingleInstance.takeOver(lockFile, Path.of(System.getProperty("user.home"), ".basketverse", "jcef-bundle"),
                        java.time.Duration.ofSeconds(10));
            }
            if (lock.isEmpty()) {
                Platform.exit();
                return;
            }
        }
        instanceLock = lock.get();

        theme = new ThemeService(DesignTokens.load(), Font.getFamilies());
        theme.apply(ThemeService.Mode.parse(prefs.getString("theme", "light")));

        SplashScreen splash = new SplashScreen(theme, VERSION);
        icons(splash.stage());
        splash.show();

        String devUrl = System.getProperty("basketverse.devUrl");
        Path webRoot = devUrl == null ? resolveWebRoot() : null;
        URI apiUrl = URI.create(System.getProperty("basketverse.apiUrl", "http://localhost:8080"));
        server = new LocalAppServer(webRoot, devUrl, apiUrl);
        server.start();
        String appOrigin = devUrl != null ? devUrl : server.origin();

        // Chromium hors du fil JavaFX : la fenêtre d'accueil reste réactive pendant le téléchargement.
        Path cefDir = Path.of(System.getProperty("user.home"), ".basketverse", "jcef-bundle");
        Thread boot = new Thread(() -> {
            try {
                CefApp app = CefBootstrap.start(cefDir, devTools, splash::onProgress);
                Platform.runLater(() -> {
                    cefApp = app;
                    openMainWindow(appOrigin);
                    splash.close(!prefs.getBoolean("reducedMotion", false));
                });
            } catch (Throwable t) {
                System.getLogger("basketverse").log(System.Logger.Level.ERROR, "Démarrage de Chromium impossible", t);
                splash.fail("Impossible de démarrer Chromium embarqué : " + t.getMessage()
                        + "\nVérifiez la connexion Internet au premier lancement, puis relancez.");
            }
        }, "basketverse-cef-boot");
        boot.setDaemon(true);
        boot.start();
    }

    private void openMainWindow(String appOrigin) {
        client = cefApp.createClient();
        NavigationGuard guard = new NavigationGuard(appOrigin, url -> getHostServices().showDocument(url));
        client.addRequestHandler(guard.requestHandler());
        client.addLifeSpanHandler(guard.lifeSpanHandler());
        client.addDisplayHandler(BrowserDiagnostics.console(devTools));
        client.addLoadHandler(BrowserDiagnostics.load());

        notifications = new NotificationService(() -> stage, id -> {
            ObjectNode e = event("notify.clicked");
            e.putObject("payload").put("id", id);
            emitEvent(e);
        });
        videos = new VideoImportService(server, Path.of(System.getProperty("user.home"), ".basketverse", "media"),
                FfmpegTools::locate, payload -> Platform.runLater(() -> {
                    ObjectNode e = event("video.progress");
                    e.set("payload", payload);
                    emitEvent(e);
                }));
        NativeCommands commands = new NativeCommands(() -> stage, server, VERSION, CefBootstrap.chromiumVersion(cefApp), prefs,
                videos::importVideo, notifications::show,
                new com.basketverse.desktop.media.VideoExportService(Path.of(System.getProperty("user.home"), ".basketverse", "exports-tmp"), FfmpegTools::locate));
        BridgeDispatcher dispatcher = new BridgeDispatcher(commands.handlers(),
                url -> url != null && !url.startsWith("devtools://") && guard.isAllowed(url), bridgeAudit, bridgeSchema);
        client.addMessageRouter(BridgeRouter.create(dispatcher));

        browser = new FxOsrBrowser(client, appOrigin + "/", null);
        FxBrowserView view = new FxBrowserView(browser);
        browser.createImmediately();

        menus = new AppMenus(this, devTools);
        menus.sync(theme.mode() == ThemeService.Mode.DARK, prefs.getBoolean("reducedMotion", false));

        // Préférence modifiée par React (prefs.set) : thème JavaFX et cases des menus suivent.
        prefs.onChange((key, value) -> Platform.runLater(() -> onPreferenceChanged(key, value)));

        BorderPane root = new BorderPane(view);
        root.setTop(menus.bar());
        if (devTools) root.setBottom(statusBar(view));

        Scene scene = new Scene(root);
        theme.attach(scene);
        stage.setScene(scene);
        stage.setTitle("BASKETVERSE");
        stage.setMinWidth(WindowState.MIN_WIDTH);
        stage.setMinHeight(WindowState.MIN_HEIGHT);
        icons(stage);
        restoreWindow();
        // Mise en veille de l'interface quand la fenêtre est réduite : React met la vidéo en pause.
        stage.iconifiedProperty().addListener((o, was, now) -> emitSystemEvent(now ? "suspend" : "resume", null));
        stage.setOnCloseRequest(e -> {
            saveWindow();
            emitSystemEvent("close-requested", null);
        });
        stage.show();
        view.requestFocus();
    }

    // ------------------------------------------------------------------ Préférences et thème

    private void onPreferenceChanged(String key, JsonNode value) {
        if ("theme".equals(key)) theme.apply(ThemeService.Mode.parse(value.asText("dark")));
        if (menus != null) menus.sync(theme.mode() == ThemeService.Mode.DARK, prefs.getBoolean("reducedMotion", false));
    }

    /** Changement venu des menus : appliqué ici, puis signalé à React (prefs.changed). */
    private void setPreferenceFromMenu(String key, JsonNode value) {
        prefs.set(key, value);
        ObjectNode e = event("prefs.changed");
        ObjectNode payload = e.putObject("payload");
        payload.put("key", key);
        payload.set("value", value);
        emitEvent(e);
    }

    @Override
    public void setDarkTheme(boolean dark) {
        setPreferenceFromMenu("theme", TextNode.valueOf(dark ? "dark" : "light"));
    }

    @Override
    public void setReducedMotion(boolean reduced) {
        setPreferenceFromMenu("reducedMotion", BooleanNode.valueOf(reduced));
    }

    // ------------------------------------------------------------------ Actions des menus

    @Override
    public void shortcut(String name) {
        emitSystemEvent("shortcut", name);
    }

    @Override
    public void toggleFullScreen() {
        stage.setFullScreen(!stage.isFullScreen());
    }

    @Override
    public void reload() {
        if (browser != null) browser.reload();
    }

    @Override
    public void quit() {
        saveWindow();
        stage.close();
        Platform.exit();
    }

    @Override
    public void openLogs() {
        try {
            Files.createDirectories(bridgeAudit.directory());
            getHostServices().showDocument(bridgeAudit.directory().toUri().toString());
        } catch (Exception e) {
            System.getLogger("basketverse").log(System.Logger.Level.WARNING, "Dossier des journaux inaccessible", e);
        }
    }

    @Override
    public void about() {
        Alert alert = new Alert(Alert.AlertType.INFORMATION);
        alert.initOwner(stage);
        alert.setTitle("À propos de BASKETVERSE");
        alert.setHeaderText("BASKETVERSE " + VERSION);
        alert.setContentText(String.join("\n",
                "Plateforme de coaching et d'auto-entraînement sportif.",
                "Chromium " + CefBootstrap.chromiumVersion(cefApp),
                "Java " + System.getProperty("java.version") + " · JavaFX " + System.getProperty("javafx.version", "?"),
                "Système : " + System.getProperty("os.name")));
        theme.attach(alert.getDialogPane().getScene());
        alert.showAndWait();
    }

    // ------------------------------------------------------------------ Fenêtre

    private void restoreWindow() {
        Rectangle2D primary = Screen.getPrimary().getVisualBounds();
        List<Rectangle2D> screens = Screen.getScreens().stream().map(Screen::getVisualBounds).toList();
        windowState = WindowState.load(windowPrefs, primary).fitOn(screens, primary);
        windowState.applyTo(stage);
    }

    private void saveWindow() {
        if (windowState == null || stage == null) return;
        windowState = WindowState.of(stage, windowState);
        windowState.save(windowPrefs);
    }

    private void icons(Stage s) {
        for (int size : new int[] {16, 32, 48, 64, 128, 256}) {
            var url = getClass().getResource("/icons/basketverse-" + size + ".png");
            if (url != null) s.getIcons().add(new Image(url.toExternalForm()));
        }
    }

    /** Barre de diagnostic (mode développeur) : images reçues de Chromium / affichées par JavaFX. */
    private HBox statusBar(FxBrowserView view) {
        Label stats = new Label();
        HBox bar = new HBox(stats);
        bar.getStyleClass().add("status-bar");
        new AnimationTimer() {
            private long last;
            private long lastIn;
            private long lastOut;

            @Override
            public void handle(long now) {
                if (now - last < 1_000_000_000L) return;
                long in = view.framesReceived();
                long out = view.framesPresented();
                double secs = last == 0 ? 1 : (now - last) / 1e9;
                stats.setText(String.format("Chromium → %d i/s · JavaFX ← %d i/s · %s",
                        Math.round((in - lastIn) / secs), Math.round((out - lastOut) / secs), server.origin()));
                last = now;
                lastIn = in;
                lastOut = out;
            }
        }.start();
        return bar;
    }

    // ------------------------------------------------------------------ Pont : événements JavaFX → React

    private ObjectNode event(String type) {
        ObjectNode e = json.createObjectNode();
        e.put("v", BridgeDispatcher.VERSION);
        e.put("id", UUID.randomUUID().toString());
        e.put("kind", "event");
        e.put("type", type);
        return e;
    }

    private void emitSystemEvent(String type, String shortcut) {
        if (browser == null) return;
        ObjectNode e = event("system.event");
        ObjectNode payload = e.putObject("payload");
        payload.put("type", type);
        if (shortcut != null) payload.put("shortcut", shortcut);
        emitEvent(e);
    }

    /** Tout événement vers React est validé contre le contrat avant envoi ; un événement hors contrat est bloqué et journalisé. */
    private void emitEvent(ObjectNode e) {
        if (browser == null) return;
        List<String> invalid = bridgeSchema.validate(e, "#/$defs/EventMessage");
        if (!invalid.isEmpty()) {
            bridgeAudit.internalError(e.path("id").asText(), e.path("type").asText(),
                    new IllegalStateException("Événement hors contrat : " + invalid));
            return;
        }
        BridgeRouter.emit(browser, e.toString());
    }

    private static Path resolveWebRoot() {
        String configured = System.getProperty("basketverse.webRoot");
        Path candidate = configured != null ? Path.of(configured) : Path.of("..", "basketverse-web", "dist");
        if (!Files.isRegularFile(candidate.resolve("index.html"))) {
            throw new IllegalStateException("Build web introuvable dans " + candidate.toAbsolutePath()
                    + " — lancer « npm run build » dans basketverse-web, ou passer -Dbasketverse.devUrl=http://localhost:5173");
        }
        return candidate;
    }

    @Override
    public void stop() {
        if (videos != null) videos.close();
        if (notifications != null) notifications.close();
        if (browser != null) browser.close(true);
        if (client != null) client.dispose();
        if (cefApp != null) cefApp.dispose();
        if (server != null) server.close();
    }
}
