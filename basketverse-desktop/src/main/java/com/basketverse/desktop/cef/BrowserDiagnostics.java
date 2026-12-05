package com.basketverse.desktop.cef;

import org.cef.CefSettings;
import org.cef.browser.CefBrowser;
import org.cef.browser.CefFrame;
import org.cef.handler.CefDisplayHandlerAdapter;
import org.cef.handler.CefLoadHandler;
import org.cef.handler.CefLoadHandlerAdapter;

import java.lang.System.Logger;
import java.lang.System.Logger.Level;

/**
 * Diagnostic du contenu web : erreurs JavaScript et échecs de chargement de la page sont recopiés
 * dans le journal de l'application (sinon invisibles hors des outils de développement).
 */
public final class BrowserDiagnostics {

    private static final Logger LOG = System.getLogger("basketverse.web");

    private BrowserDiagnostics() {}

    public static CefDisplayHandlerAdapter console(boolean verbose) {
        return new CefDisplayHandlerAdapter() {
            @Override
            public boolean onConsoleMessage(CefBrowser browser, CefSettings.LogSeverity level, String message, String source, int line) {
                boolean serious = level == CefSettings.LogSeverity.LOGSEVERITY_ERROR || level == CefSettings.LogSeverity.LOGSEVERITY_FATAL
                        || level == CefSettings.LogSeverity.LOGSEVERITY_WARNING;
                if (serious || verbose) {
                    LOG.log(serious ? Level.WARNING : Level.INFO, "console " + level + " : " + message + " (" + source + ":" + line + ")");
                }
                return false;
            }
        };
    }

    public static CefLoadHandlerAdapter load() {
        return new CefLoadHandlerAdapter() {
            @Override
            public void onLoadEnd(CefBrowser browser, CefFrame frame, int httpStatusCode) {
                if (frame.isMain()) LOG.log(Level.INFO, "page chargée (HTTP " + httpStatusCode + ") : " + frame.getURL());
            }

            @Override
            public void onLoadError(CefBrowser browser, CefFrame frame, CefLoadHandler.ErrorCode errorCode, String errorText, String failedUrl) {
                if (errorCode != CefLoadHandler.ErrorCode.ERR_ABORTED) {
                    LOG.log(Level.ERROR, "échec de chargement " + errorCode + " " + errorText + " : " + failedUrl);
                }
            }
        };
    }
}
