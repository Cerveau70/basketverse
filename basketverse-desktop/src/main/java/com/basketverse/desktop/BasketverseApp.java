package com.basketverse.desktop;

import com.basketverse.desktop.bridge.BridgeAuditLog;
import com.basketverse.desktop.bridge.BridgeDispatcher;
import com.basketverse.desktop.bridge.NativeCommands;
import com.basketverse.desktop.cef.BridgeRouter;
import com.basketverse.desktop.cef.CefBootstrap;
import com.basketverse.desktop.cef.FxBrowserView;
import com.basketverse.desktop.cef.NavigationGuard;
import com.basketverse.desktop.server.LocalAppServer;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import javafx.animation.AnimationTimer;
import javafx.application.Application;
import javafx.application.Platform;
import javafx.scene.Scene;
import javafx.scene.control.Label;
import javafx.scene.control.Menu;
import javafx.scene.control.MenuBar;
import javafx.scene.control.MenuItem;
import javafx.scene.input.KeyCombination;
import javafx.scene.layout.BorderPane;
import javafx.scene.layout.HBox;
import javafx.stage.Stage;
import org.cef.CefApp;
import org.cef.CefClient;
import org.cef.browser.FxOsrBrowser;

import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Objects;
import java.util.UUID;

/**
 * Conteneur desktop (§7.4) :
 * 1. JavaFX démarre ; 2. Chromium embarqué est initialisé ; 3. le frontend React est chargé
 * (build local servi en 127.0.0.1, ou serveur Vite avec -Dbasketverse.devUrl) ;
 * 4–5. l'utilisateur interagit avec React, qui demande les fonctions natives via le pont.
 */
public final class BasketverseApp extends Application {

    public static final String VERSION = "0.0.1";

    private CefApp cefApp;
    private CefClient client;
    private FxOsrBrowser browser;
    private LocalAppServer server;
    private final ObjectMapper json = new ObjectMapper();

    @Override
    public void start(Stage stage) throws Exception {
        String devUrl = System.getProperty("basketverse.devUrl");
        Path webRoot = devUrl == null ? resolveWebRoot() : null;

        URI apiUrl = URI.create(System.getProperty("basketverse.apiUrl", "http://localhost:8080"));
        server = new LocalAppServer(webRoot, devUrl, apiUrl);
        server.start();
        String appOrigin = devUrl != null ? devUrl : server.origin();

        Path cefDir = Path.of(System.getProperty("user.home"), ".basketverse", "jcef-bundle");
        cefApp = CefBootstrap.start(cefDir, Boolean.getBoolean("basketverse.devTools"));
        client = cefApp.createClient();

        NavigationGuard guard = new NavigationGuard(appOrigin);
        client.addRequestHandler(guard.requestHandler());
        client.addLifeSpanHandler(guard.lifeSpanHandler());

        NativeCommands commands = new NativeCommands(() -> stage, server, VERSION, CefBootstrap.chromiumVersion(cefApp));
        BridgeDispatcher dispatcher = new BridgeDispatcher(commands.handlers(),
                url -> url != null && !url.startsWith("devtools://") && guard.isAllowed(url), new BridgeAuditLog());
        client.addMessageRouter(BridgeRouter.create(dispatcher));

        browser = new FxOsrBrowser(client, appOrigin + "/", null);
        FxBrowserView view = new FxBrowserView(browser);
        browser.createImmediately();

        BorderPane root = new BorderPane(view);
        root.setTop(buildMenu(stage));
        root.setBottom(buildStatusBar(view));

        Scene scene = new Scene(root, 1360, 860);
        scene.getStylesheets().add(Objects.requireNonNull(getClass().getResource("/basketverse.css")).toExternalForm());
        stage.setTitle("BASKETVERSE");
        stage.setMinWidth(1024);
        stage.setMinHeight(700);
        stage.setScene(scene);
        stage.setOnCloseRequest(e -> emitSystemEvent("close-requested", null));
        stage.show();
        view.requestFocus();
    }

    /** Menus natifs (NF-10) ; les raccourcis sont gérés par JavaFX et relayés à React (§12). */
    private MenuBar buildMenu(Stage stage) {
        MenuItem importVideo = new MenuItem("Importer une vidéo…");
        importVideo.setAccelerator(KeyCombination.keyCombination("Shortcut+O"));
        importVideo.setOnAction(e -> emitSystemEvent("shortcut", "import-video"));
        MenuItem quit = new MenuItem("Quitter");
        quit.setAccelerator(KeyCombination.keyCombination("Shortcut+Q"));
        quit.setOnAction(e -> stage.close());

        MenuItem reload = new MenuItem("Recharger");
        reload.setAccelerator(KeyCombination.keyCombination("Shortcut+R"));
        reload.setOnAction(e -> browser.reload());
        MenuItem resetZoom = new MenuItem("Plan général (vidéo)");
        resetZoom.setAccelerator(KeyCombination.keyCombination("Shortcut+0"));
        resetZoom.setOnAction(e -> emitSystemEvent("shortcut", "video-reset-zoom"));

        MenuBar bar = new MenuBar(new Menu("Fichier", null, importVideo, quit), new Menu("Affichage", null, reload, resetZoom));
        bar.setUseSystemMenuBar(true);
        return bar;
    }

    /** Barre d'état de diagnostic J0 : images reçues de Chromium / affichées par JavaFX. */
    private HBox buildStatusBar(FxBrowserView view) {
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

    private void emitSystemEvent(String type, String shortcut) {
        if (browser == null) return;
        ObjectNode e = json.createObjectNode();
        e.put("v", BridgeDispatcher.VERSION);
        e.put("id", UUID.randomUUID().toString());
        e.put("kind", "event");
        e.put("type", "system.event");
        ObjectNode payload = e.putObject("payload");
        payload.put("type", type);
        if (shortcut != null) payload.put("shortcut", shortcut);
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
        if (browser != null) browser.close(true);
        if (client != null) client.dispose();
        if (cefApp != null) cefApp.dispose();
        if (server != null) server.close();
        Platform.exit();
    }
}
