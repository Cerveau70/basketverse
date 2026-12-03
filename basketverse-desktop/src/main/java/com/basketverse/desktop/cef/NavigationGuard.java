package com.basketverse.desktop.cef;

import org.cef.browser.CefBrowser;
import org.cef.browser.CefFrame;
import org.cef.handler.CefLifeSpanHandlerAdapter;
import org.cef.handler.CefRequestHandlerAdapter;
import org.cef.network.CefRequest;

import java.lang.System.Logger;
import java.util.function.Consumer;
import java.lang.System.Logger.Level;

/**
 * Restriction de navigation à l'origine de l'application (§8.2) : aucune page externe ne
 * peut être chargée dans le conteneur, aucune fenêtre surgissante n'est ouverte.
 */
public final class NavigationGuard {

    private static final Logger LOG = System.getLogger("basketverse.navigation");
    private final String allowedOrigin;
    private final Consumer<String> openExternally;

    /**
     * @param openExternally ouvre une adresse dans le navigateur du système (liens d'aide,
     *                       documentation) : jamais dans le conteneur.
     */
    public NavigationGuard(String allowedOrigin, Consumer<String> openExternally) {
        this.allowedOrigin = stripSlash(allowedOrigin);
        this.openExternally = openExternally;
    }

    /** Seuls les liens web classiques sont confiés au navigateur système (jamais file:, javascript:…). */
    public static boolean isExternalWebLink(String url) {
        return url != null && (url.startsWith("https://") || url.startsWith("http://")) && !url.contains("\n") && !url.contains("\r");
    }

    public boolean isAllowed(String url) {
        if (url == null) return false;
        if (url.startsWith("devtools://")) return true;
        return url.equals(allowedOrigin) || url.startsWith(allowedOrigin + "/");
    }

    public CefRequestHandlerAdapter requestHandler() {
        return new CefRequestHandlerAdapter() {
            @Override
            public boolean onBeforeBrowse(CefBrowser browser, CefFrame frame, CefRequest request, boolean userGesture, boolean isRedirect) {
                String url = request.getURL();
                if (isAllowed(url)) return false;
                if (userGesture && frame.isMain() && isExternalWebLink(url)) {
                    LOG.log(Level.INFO, "lien externe ouvert dans le navigateur du système : {0}", url);
                    openExternally.accept(url);
                } else {
                    LOG.log(Level.WARNING, "navigation bloquée vers {0}", url);
                }
                return true; // true = annuler dans le conteneur
            }
        };
    }

    public CefLifeSpanHandlerAdapter lifeSpanHandler() {
        return new CefLifeSpanHandlerAdapter() {
            @Override
            public boolean onBeforePopup(CefBrowser browser, CefFrame frame, String targetUrl, String targetFrameName) {
                if (isExternalWebLink(targetUrl) && !isAllowed(targetUrl)) {
                    LOG.log(Level.INFO, "lien externe (nouvel onglet) ouvert dans le navigateur du système : {0}", targetUrl);
                    openExternally.accept(targetUrl);
                } else {
                    LOG.log(Level.WARNING, "fenêtre surgissante bloquée : {0}", targetUrl);
                }
                return true; // jamais de seconde fenêtre dans le conteneur
            }
        };
    }

    private static String stripSlash(String s) {
        return s.endsWith("/") ? s.substring(0, s.length() - 1) : s;
    }
}
