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
        // Profil Chromium propre à BASKETVERSE. Sans root_cache_path, CEF utilise un dossier commun à toutes les
        // applications CEF du poste (AppData\Local\CEF\User Data) : si l'une d'elles est ouverte, Chromium
        // refuse de démarrer (« ContentMainRun failed with exit code 21 ») et la fenêtre reste blanche.
        File root = profileDir(installDir).toFile();
        builder.getCefSettings().root_cache_path = root.getAbsolutePath();
        builder.getCefSettings().cache_path = new File(root, "cache").getAbsolutePath();
        stopOrphanHelpers(installDir);
        // Lecture vidéo sans geste utilisateur (prototype) et images OSR à 60 i/s.
        builder.addJcefArgs("--autoplay-policy=no-user-gesture-required");
        if (devTools) builder.addJcefArgs("--remote-debugging-port=9222");
        builder.setAppHandler(new MavenCefAppHandlerAdapter() {
        });
        CefApp app = builder.build();
        awaitInitialized();
        return app;
    }

    static Path profileDir(Path installDir) {
        return installDir.toAbsolutePath().getParent().resolve("cef-profile");
    }

    /**
     * Arrête les processus Chromium restés orphelins d'une session précédente (arrêt brutal) : ils
     * garderaient le profil verrouillé. Seuls les programmes du dossier de BASKETVERSE sont visés, et
     * le verrou d'instance unique garantit qu'aucune autre fenêtre BASKETVERSE ne les utilise.
     */
    static int stopOrphanHelpers(Path installDir) {
        Path dir = installDir.toAbsolutePath().normalize();
        long self = ProcessHandle.current().pid();
        int[] stopped = {0};
        ProcessHandle.allProcesses()
                .filter(p -> p.pid() != self)
                .filter(p -> p.info().command().map(c -> {
                    try {
                        return Path.of(c).toAbsolutePath().normalize().startsWith(dir);
                    } catch (RuntimeException e) {
                        return false;
                    }
                }).orElse(false))
                .forEach(p -> {
                    if (p.destroyForcibly()) stopped[0]++;
                });
        if (stopped[0] > 0) {
            System.getLogger("basketverse").log(System.Logger.Level.WARNING, stopped[0] + " processus Chromium orphelin(s) arrêté(s)");
            try {
                Thread.sleep(800);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        }
        return stopped[0];
    }

    /** L'échec d'initialisation est asynchrone : on l'attend pour l'afficher au lieu d'une fenêtre blanche. */
    private static void awaitInitialized() throws InterruptedException {
        long end = System.currentTimeMillis() + 30_000;
        while (System.currentTimeMillis() < end) {
            CefApp.CefAppState state = CefApp.getState();
            if (state == CefApp.CefAppState.INITIALIZED) return;
            if (state == CefApp.CefAppState.INITIALIZATION_FAILED) {
                throw new IllegalStateException("Chromium n'a pas pu démarrer (profil utilisé par un autre processus). "
                        + "Fermez toutes les fenêtres BASKETVERSE, ou redémarrez l'ordinateur");
            }
            Thread.sleep(100);
        }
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
