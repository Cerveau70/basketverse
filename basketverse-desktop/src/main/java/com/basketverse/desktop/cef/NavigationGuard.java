package com.basketverse.desktop.cef;

import org.cef.browser.CefBrowser;
import org.cef.browser.CefFrame;
import org.cef.handler.CefLifeSpanHandlerAdapter;
import org.cef.handler.CefRequestHandlerAdapter;
import org.cef.network.CefRequest;

import java.lang.System.Logger;
import java.lang.System.Logger.Level;

/**
 * Restriction de navigation à l'origine de l'application (§8.2) : aucune page externe ne
 * peut être chargée dans le conteneur, aucune fenêtre surgissante n'est ouverte.
 */
public final class NavigationGuard {

    private static final Logger LOG = System.getLogger("basketverse.navigation");
    private final String allowedOrigin;

    public NavigationGuard(String allowedOrigin) {
        this.allowedOrigin = stripSlash(allowedOrigin);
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
                boolean blocked = !isAllowed(request.getURL());
                if (blocked) LOG.log(Level.WARNING, "navigation bloquée vers {0}", request.getURL());
                return blocked; // true = annuler
            }
        };
    }

    public CefLifeSpanHandlerAdapter lifeSpanHandler() {
        return new CefLifeSpanHandlerAdapter() {
            @Override
            public boolean onBeforePopup(CefBrowser browser, CefFrame frame, String targetUrl, String targetFrameName) {
                LOG.log(Level.WARNING, "fenêtre surgissante bloquée : {0}", targetUrl);
                return true; // true = annuler
            }
        };
    }

    private static String stripSlash(String s) {
        return s.endsWith("/") ? s.substring(0, s.length() - 1) : s;
    }
}
