package org.cef.browser;

import org.cef.CefClient;
import org.cef.callback.CefDragData;
import org.cef.handler.CefAcceleratedPaintInfo;
import org.cef.handler.CefRenderHandler;
import org.cef.handler.CefScreenInfo;

import java.awt.Canvas;
import java.awt.Component;
import java.awt.Point;
import java.awt.Rectangle;
import java.awt.event.KeyEvent;
import java.awt.event.MouseEvent;
import java.awt.event.MouseWheelEvent;
import java.awt.image.BufferedImage;
import java.nio.ByteBuffer;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.function.Consumer;

/**
 * Navigateur JCEF en rendu hors écran (OSR) sans JOGL ni composant AWT affiché.
 *
 * <p>JCEF est conçu pour Swing : son navigateur OSR standard peint dans un GLCanvas AWT,
 * qu'on ne peut pas intégrer proprement dans une scène JavaFX (SwingNode refuse les
 * composants lourds). Cette classe reçoit les images BGRA de Chromium via
 * {@link #onPaint} et les transmet à un consommateur ({@code FxBrowserView}) qui les
 * affiche dans un {@code PixelBuffer} JavaFX. Les entrées (souris, molette, clavier)
 * sont relayées sous forme d'événements AWT synthétiques.</p>
 *
 * <p>Placée dans le paquet {@code org.cef.browser} car {@link CefBrowser_N} y est
 * package-private (même approche que l'intégration JCEF de JetBrains).</p>
 */
public final class FxOsrBrowser extends CefBrowser_N implements CefRenderHandler {

    /** Image reçue de Chromium : tampon BGRA prémultiplié, valable uniquement pendant l'appel. */
    public record Frame(ByteBuffer bgra, int width, int height, boolean popup, Rectangle popupRect, Rectangle[] dirtyRects) {}

    /** Composant AWT jamais affiché : source des événements synthétiques et ancre attendue par JCEF. */
    private final Canvas eventSource = new Canvas();
    private final CopyOnWriteArrayList<Consumer<CefPaintEvent>> paintListeners = new CopyOnWriteArrayList<>();
    private final CopyOnWriteArrayList<Consumer<CefAcceleratedPaintEvent>> acceleratedListeners = new CopyOnWriteArrayList<>();

    private volatile Consumer<Frame> frameConsumer = f -> { };
    private volatile Consumer<Integer> cursorConsumer = c -> { };
    private volatile Rectangle viewRect = new Rectangle(0, 0, 1, 1);
    private volatile Rectangle popupRect = new Rectangle(0, 0, 0, 0);
    private volatile double scaleFactor = 1.0;
    private volatile Point screenOrigin = new Point(0, 0);
    private volatile BufferedImage lastFrame;

    public FxOsrBrowser(CefClient client, String url, CefRequestContext context) {
        super(client, url, context, null, null, null);
    }

    // ---------------------------------------------------------------- API pour la vue JavaFX

    public void setFrameConsumer(Consumer<Frame> consumer) {
        this.frameConsumer = consumer;
    }

    public void setCursorConsumer(Consumer<Integer> consumer) {
        this.cursorConsumer = consumer;
    }

    /** Taille logique (DIP) et facteur d'échelle de l'écran (HiDPI). */
    public void resize(int width, int height, double scale) {
        boolean scaleChanged = scale != scaleFactor;
        viewRect = new Rectangle(0, 0, Math.max(1, width), Math.max(1, height));
        scaleFactor = scale;
        // Chromium relit getScreenInfo/getViewRect à chaque redimensionnement.
        wasResized(viewRect.width, viewRect.height);
        if (scaleChanged) invalidate();
    }

    public void setScreenOrigin(int x, int y) {
        screenOrigin = new Point(x, y);
    }

    public Component eventSource() {
        return eventSource;
    }

    public void forwardMouse(MouseEvent e) {
        sendMouseEvent(e);
    }

    public void forwardWheel(MouseWheelEvent e) {
        sendMouseWheelEvent(e);
    }

    public void forwardKey(KeyEvent e) {
        sendKeyEvent(e);
    }

    public void keepLastFrame(BufferedImage image) {
        this.lastFrame = image;
    }

    // ---------------------------------------------------------------- CefBrowser

    @Override
    public void createImmediately() {
        // OSR : aucun handle de fenêtre parent (0), aucun canvas.
        createBrowser(getClient(), 0, getUrl(), true, false, null, getRequestContext());
    }

    @Override
    public Component getUIComponent() {
        return eventSource;
    }

    @Override
    public CefRenderHandler getRenderHandler() {
        return this;
    }

    @Override
    protected CefBrowser_N createDevToolsBrowser(CefClient client, String url, CefRequestContext context,
                                                 CefBrowser_N parent, Point inspectAt) {
        // Outils de développement : utiliser --remote-debugging-port (voir CefBootstrap).
        return null;
    }

    @Override
    public CompletableFuture<BufferedImage> createScreenshot(boolean nativeResolution) {
        return CompletableFuture.completedFuture(lastFrame);
    }

    // ---------------------------------------------------------------- CefRenderHandler

    @Override
    public Rectangle getViewRect(CefBrowser browser) {
        return viewRect;
    }

    @Override
    public boolean getScreenInfo(CefBrowser browser, CefScreenInfo screenInfo) {
        Rectangle r = viewRect.getBounds();
        screenInfo.Set(scaleFactor, 32, 8, false, r, r);
        return true;
    }

    @Override
    public Point getScreenPoint(CefBrowser browser, Point viewPoint) {
        Point p = new Point(screenOrigin);
        p.translate(viewPoint.x, viewPoint.y);
        return p;
    }

    @Override
    public void onPopupShow(CefBrowser browser, boolean show) {
        if (!show) {
            popupRect = new Rectangle(0, 0, 0, 0);
            invalidate();
        }
    }

    @Override
    public void onPopupSize(CefBrowser browser, Rectangle size) {
        popupRect = size;
    }

    @Override
    public void onPaint(CefBrowser browser, boolean popup, Rectangle[] dirtyRects, ByteBuffer buffer, int width, int height) {
        frameConsumer.accept(new Frame(buffer, width, height, popup, popupRect, dirtyRects));
        if (!paintListeners.isEmpty()) {
            CefPaintEvent event = new CefPaintEvent(browser, popup, dirtyRects, buffer, width, height);
            paintListeners.forEach(l -> l.accept(event));
        }
    }

    @Override
    public void onAcceleratedPaint(CefBrowser browser, boolean popup, Rectangle[] dirtyRects, CefAcceleratedPaintInfo info) {
        // Textures partagées non utilisées au J0 (piste d'optimisation, voir note de faisabilité).
    }

    @Override
    public void addOnPaintListener(Consumer<CefPaintEvent> listener) {
        paintListeners.add(listener);
    }

    @Override
    public void setOnPaintListener(Consumer<CefPaintEvent> listener) {
        paintListeners.clear();
        paintListeners.add(listener);
    }

    @Override
    public void removeOnPaintListener(Consumer<CefPaintEvent> listener) {
        paintListeners.remove(listener);
    }

    @Override
    public void addOnAcceleratedPaintListener(Consumer<CefAcceleratedPaintEvent> listener) {
        acceleratedListeners.add(listener);
    }

    @Override
    public void setOnAcceleratedPaintListener(Consumer<CefAcceleratedPaintEvent> listener) {
        acceleratedListeners.clear();
        acceleratedListeners.add(listener);
    }

    @Override
    public void removeOnAcceleratedPaintListener(Consumer<CefAcceleratedPaintEvent> listener) {
        acceleratedListeners.remove(listener);
    }

    @Override
    public boolean onCursorChange(CefBrowser browser, int cursorType) {
        cursorConsumer.accept(cursorType);
        return true;
    }

    @Override
    public boolean startDragging(CefBrowser browser, CefDragData dragData, int mask, int x, int y) {
        // Glisser-déposer vers l'extérieur non pris en charge au J0 : on annule proprement.
        return false;
    }

    @Override
    public void updateDragCursor(CefBrowser browser, int operation) {
    }
}
