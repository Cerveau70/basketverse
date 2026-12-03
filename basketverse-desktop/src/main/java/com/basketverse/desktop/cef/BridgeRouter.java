package com.basketverse.desktop.cef;

import com.basketverse.desktop.bridge.BridgeDispatcher;
import org.cef.browser.CefBrowser;
import org.cef.browser.CefFrame;
import org.cef.browser.CefMessageRouter;
import org.cef.callback.CefQueryCallback;
import org.cef.handler.CefMessageRouterHandlerAdapter;

/**
 * Raccorde {@code window.cefQuery} (CefMessageRouter) au {@link BridgeDispatcher}.
 * Les événements JavaFX → React passent par {@link #emit}.
 */
public final class BridgeRouter {

    private BridgeRouter() {
    }

    public static CefMessageRouter create(BridgeDispatcher dispatcher) {
        CefMessageRouter router = CefMessageRouter.create();
        router.addHandler(new CefMessageRouterHandlerAdapter() {
            @Override
            public boolean onQuery(CefBrowser browser, CefFrame frame, long queryId, String request,
                                   boolean persistent, CefQueryCallback callback) {
                dispatcher.dispatch(request, frame.getURL()).thenAccept(reply -> {
                    if (reply.ok()) callback.success(reply.json());
                    else callback.failure(400, reply.json());
                });
                return true;
            }
        }, true);
        return router;
    }

    /** Envoie un événement (system.event, prefs.changed…) au frontend. */
    public static void emit(CefBrowser browser, String eventJson) {
        // Le JSON est passé comme littéral de chaîne JS échappé : aucune interprétation de code.
        String literal = eventJson.replace("\\", "\\\\").replace("'", "\\'").replace("\n", "\\n")
                .replace("\r", "\\r").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
        browser.executeJavaScript("window.__bvBridgeEvent && window.__bvBridgeEvent('" + literal + "')", "bridge://event", 0);
    }
}
