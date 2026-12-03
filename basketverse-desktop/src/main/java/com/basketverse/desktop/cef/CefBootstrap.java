package com.basketverse.desktop.cef;

import me.friwi.jcefmaven.CefAppBuilder;
import me.friwi.jcefmaven.IProgressHandler;
import me.friwi.jcefmaven.MavenCefAppHandlerAdapter;
import org.cef.CefApp;

import java.io.File;
import java.nio.file.Path;

/**
 * Initialisation de Chromium embarqué via jcefmaven (natifs téléchargés au premier lancement,
 * puis embarqués par l'installateur en phase 7).
 */
public final class CefBootstrap {

    private CefBootstrap() {
    }

    public static CefApp start(Path installDir, boolean devTools, IProgressHandler progress) throws Exception {
        CefAppBuilder builder = new CefAppBuilder();
        builder.setProgressHandler(progress);
        builder.setInstallDir(installDir.toFile());
        // Rendu hors écran : l'image est affichée par JavaFX (FxBrowserView).
        builder.getCefSettings().windowless_rendering_enabled = true;
        builder.getCefSettings().log_severity = org.cef.CefSettings.LogSeverity.LOGSEVERITY_WARNING;
        builder.getCefSettings().cache_path = new File(installDir.toFile(), "cache").getAbsolutePath();
        // Lecture vidéo sans geste utilisateur (prototype) et images OSR à 60 i/s.
        builder.addJcefArgs("--autoplay-policy=no-user-gesture-required");
        if (devTools) builder.addJcefArgs("--remote-debugging-port=9222");
        builder.setAppHandler(new MavenCefAppHandlerAdapter() {
        });
        return builder.build();
    }

    /** Version de Chromium affichée par app.info (diagnostic J0 sur les 3 OS). */
    public static String chromiumVersion(CefApp app) {
        try {
            CefApp.CefVersion v = app.getVersion();
            return v.CHROME_VERSION_MAJOR + "." + v.CHROME_VERSION_MINOR + "." + v.CHROME_VERSION_BUILD + "." + v.CHROME_VERSION_PATCH;
        } catch (Throwable t) {
            return "inconnue";
        }
    }
}
