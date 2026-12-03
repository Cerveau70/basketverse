package com.basketverse.desktop.cef;

import javafx.application.Platform;
import javafx.scene.Cursor;
import javafx.scene.image.ImageView;
import javafx.scene.image.PixelBuffer;
import javafx.scene.image.PixelFormat;
import javafx.scene.image.WritableImage;
import javafx.scene.input.KeyCode;
import javafx.scene.input.MouseButton;
import javafx.scene.input.MouseEvent;
import javafx.scene.input.ScrollEvent;
import javafx.scene.input.ZoomEvent;
import javafx.scene.layout.Region;
import javafx.stage.Window;
import org.cef.browser.FxOsrBrowser;

import java.awt.event.InputEvent;
import java.awt.event.MouseWheelEvent;
import java.nio.ByteBuffer;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Région JavaFX affichant un {@link FxOsrBrowser} : copie des images Chromium dans un
 * {@link PixelBuffer} (format BGRA prémultiplié natif, sans conversion) et relais des
 * entrées utilisateur.
 *
 * <p>Fil CEF : {@link #onFrame} copie l'image dans un tampon arrière.<br>
 * Fil JavaFX : {@link #present} recopie dans le tampon du PixelBuffer, au plus une fois par
 * impulsion JavaFX (les images intermédiaires sont fusionnées).</p>
 */
public final class FxBrowserView extends Region {

    private final FxOsrBrowser browser;
    private final ImageView view = new ImageView();
    private final Object lock = new Object();
    private final AtomicBoolean presentScheduled = new AtomicBoolean();

    private ByteBuffer back = ByteBuffer.allocateDirect(4);
    private int backW;
    private int backH;
    /** Union des zones modifiées depuis la dernière présentation (pixels du tampon), null = rien. */
    private java.awt.Rectangle pendingDirty;

    private PixelBuffer<ByteBuffer> pixelBuffer;
    private ByteBuffer front;

    private final AtomicLong framesPresented = new AtomicLong();
    private final AtomicLong framesReceived = new AtomicLong();

    public FxBrowserView(FxOsrBrowser browser) {
        this.browser = browser;
        getStyleClass().add("browser-view");
        view.setPreserveRatio(false);
        view.setSmooth(false);
        getChildren().add(view);
        setFocusTraversable(true);

        browser.setFrameConsumer(this::onFrame);
        browser.setCursorConsumer(type -> Platform.runLater(() -> setCursor(toFxCursor(type))));

        widthProperty().addListener((o, a, b) -> syncSize());
        heightProperty().addListener((o, a, b) -> syncSize());
        sceneProperty().addListener((o, a, scene) -> {
            if (scene != null) scene.windowProperty().addListener((o2, a2, w) -> {
                if (w != null) w.renderScaleXProperty().addListener((o3, a3, b3) -> syncSize());
            });
        });
        installInputHandlers();
    }

    /** Images reçues de Chromium / images affichées : mesure de fluidité pour le J0. */
    public long framesReceived() {
        return framesReceived.get();
    }

    public long framesPresented() {
        return framesPresented.get();
    }

    @Override
    protected void layoutChildren() {
        view.setFitWidth(getWidth());
        view.setFitHeight(getHeight());
        view.relocate(0, 0);
    }

    private double renderScale() {
        Window w = getScene() != null ? getScene().getWindow() : null;
        return w != null ? w.getRenderScaleX() : 1.0;
    }

    private void syncSize() {
        int w = (int) Math.round(getWidth());
        int h = (int) Math.round(getHeight());
        if (w <= 0 || h <= 0) return;
        browser.resize(w, h, renderScale());
        var p = localToScreen(0, 0);
        if (p != null) browser.setScreenOrigin((int) p.getX(), (int) p.getY());
    }

    // ------------------------------------------------------------------ Rendu

    private void onFrame(FxOsrBrowser.Frame f) {
        framesReceived.incrementAndGet();
        ByteBuffer src = f.bgra().duplicate();
        src.rewind();
        synchronized (lock) {
            if (!f.popup()) {
                int bytes = f.width() * f.height() * 4;
                if (back.capacity() < bytes) back = ByteBuffer.allocateDirect(bytes);
                back.clear();
                src.limit(Math.min(src.capacity(), bytes));
                back.put(src);
                back.flip();
                boolean resized = backW != f.width() || backH != f.height();
                backW = f.width();
                backH = f.height();
                java.awt.Rectangle full = new java.awt.Rectangle(0, 0, backW, backH);
                if (resized || f.dirtyRects() == null || f.dirtyRects().length == 0) {
                    pendingDirty = full;
                } else {
                    for (java.awt.Rectangle r : f.dirtyRects()) addDirty(r.intersection(full));
                }
            } else {
                blitPopup(src, f);
            }
        }
        if (presentScheduled.compareAndSet(false, true)) Platform.runLater(this::present);
    }

    /** Listes déroulantes natives (&lt;select&gt;) : Chromium les peint à part, on les incruste. */
    private void blitPopup(ByteBuffer src, FxOsrBrowser.Frame f) {
        if (backW == 0) return;
        double s = renderScale();
        int px = (int) Math.round(f.popupRect().x * s);
        int py = (int) Math.round(f.popupRect().y * s);
        for (int row = 0; row < f.height(); row++) {
            int dy = py + row;
            if (dy < 0 || dy >= backH) continue;
            int x0 = Math.max(0, px);
            int x1 = Math.min(backW, px + f.width());
            if (x1 <= x0) continue;
            int len = (x1 - x0) * 4;
            int srcPos = (row * f.width() + (x0 - px)) * 4;
            int dstPos = (dy * backW + x0) * 4;
            ByteBuffer line = src.duplicate();
            line.position(srcPos).limit(srcPos + len);
            ByteBuffer dst = back.duplicate();
            dst.limit(dst.capacity()).position(dstPos);
            dst.put(line);
        }
        addDirty(new java.awt.Rectangle(px, py, f.width(), f.height()).intersection(new java.awt.Rectangle(0, 0, backW, backH)));
    }

    private void addDirty(java.awt.Rectangle r) {
        if (r.isEmpty()) return;
        pendingDirty = pendingDirty == null ? new java.awt.Rectangle(r) : pendingDirty.union(r);
    }

    private void present() {
        presentScheduled.set(false);
        synchronized (lock) {
            if (backW == 0 || backH == 0 || pendingDirty == null) return;
            if (pixelBuffer == null || pixelBuffer.getWidth() != backW || pixelBuffer.getHeight() != backH) {
                front = ByteBuffer.allocateDirect(backW * backH * 4);
                pixelBuffer = new PixelBuffer<>(backW, backH, front, PixelFormat.getByteBgraPreInstance());
                view.setImage(new WritableImage(pixelBuffer));
                pendingDirty = new java.awt.Rectangle(0, 0, backW, backH);
            }
            final java.awt.Rectangle d = pendingDirty;
            pendingDirty = null;
            // Seule la zone modifiée est recopiée puis renvoyée à la carte graphique.
            pixelBuffer.updateBuffer(pb -> {
                int stride = backW * 4;
                int rowBytes = d.width * 4;
                for (int y = d.y; y < d.y + d.height; y++) {
                    int pos = y * stride + d.x * 4;
                    ByteBuffer src = back.duplicate();
                    src.limit(pos + rowBytes).position(pos);
                    ByteBuffer dst = front.duplicate();
                    dst.limit(pos + rowBytes).position(pos);
                    dst.put(src);
                }
                return new javafx.geometry.Rectangle2D(d.x, d.y, d.width, d.height);
            });
        }
        framesPresented.incrementAndGet();
    }

    // ------------------------------------------------------------------ Entrées

    private void installInputHandlers() {
        addEventHandler(MouseEvent.MOUSE_PRESSED, e -> {
            requestFocus();
            browser.setFocus(true);
            sendMouse(e, java.awt.event.MouseEvent.MOUSE_PRESSED);
        });
        addEventHandler(MouseEvent.MOUSE_RELEASED, e -> sendMouse(e, java.awt.event.MouseEvent.MOUSE_RELEASED));
        addEventHandler(MouseEvent.MOUSE_MOVED, e -> sendMouse(e, java.awt.event.MouseEvent.MOUSE_MOVED));
        addEventHandler(MouseEvent.MOUSE_DRAGGED, e -> sendMouse(e, java.awt.event.MouseEvent.MOUSE_DRAGGED));
        addEventHandler(MouseEvent.MOUSE_ENTERED, e -> sendMouse(e, java.awt.event.MouseEvent.MOUSE_ENTERED));
        addEventHandler(MouseEvent.MOUSE_EXITED, e -> sendMouse(e, java.awt.event.MouseEvent.MOUSE_EXITED));

        addEventHandler(ScrollEvent.SCROLL, e -> {
            // WHEEL_BLOCK_SCROLL : JCEF transmet -rotation telle quelle à Chromium, en pixels.
            int dy = (int) Math.round(e.getDeltaY());
            int dx = (int) Math.round(e.getDeltaX());
            int mods = awtModifiers(e.isShiftDown(), e.isControlDown(), e.isAltDown(), e.isMetaDown(), null, false, false, false);
            if (dy != 0) browser.forwardWheel(wheel(e.getX(), e.getY(), mods, -dy));
            if (dx != 0) browser.forwardWheel(wheel(e.getX(), e.getY(), mods | InputEvent.SHIFT_DOWN_MASK, -dx));
            e.consume();
        });

        // Pincement sur pavé tactile : Chromium interprète Ctrl + molette comme un zoom.
        addEventHandler(ZoomEvent.ZOOM, e -> {
            int delta = (int) Math.round((e.getZoomFactor() - 1.0) * 400);
            if (delta != 0) browser.forwardWheel(wheel(e.getX(), e.getY(), InputEvent.CTRL_DOWN_MASK, -delta));
            e.consume();
        });

        addEventHandler(javafx.scene.input.KeyEvent.KEY_PRESSED, e -> sendKey(e, java.awt.event.KeyEvent.KEY_PRESSED));
        addEventHandler(javafx.scene.input.KeyEvent.KEY_RELEASED, e -> sendKey(e, java.awt.event.KeyEvent.KEY_RELEASED));
        addEventHandler(javafx.scene.input.KeyEvent.KEY_TYPED, e -> sendKey(e, java.awt.event.KeyEvent.KEY_TYPED));

        focusedProperty().addListener((o, a, focused) -> browser.setFocus(focused));
    }

    private MouseWheelEvent wheel(double x, double y, int mods, int rotation) {
        return new MouseWheelEvent(browser.eventSource(), MouseWheelEvent.MOUSE_WHEEL, System.currentTimeMillis(), mods,
                (int) x, (int) y, (int) x, (int) y, 0, false, MouseWheelEvent.WHEEL_BLOCK_SCROLL, 1, rotation, rotation);
    }

    private void sendMouse(MouseEvent e, int awtId) {
        int button = switch (e.getButton()) {
            case PRIMARY -> java.awt.event.MouseEvent.BUTTON1;
            case MIDDLE -> java.awt.event.MouseEvent.BUTTON2;
            case SECONDARY -> java.awt.event.MouseEvent.BUTTON3;
            default -> java.awt.event.MouseEvent.NOBUTTON;
        };
        int mods = awtModifiers(e.isShiftDown(), e.isControlDown(), e.isAltDown(), e.isMetaDown(), e.getButton(),
                e.isPrimaryButtonDown(), e.isMiddleButtonDown(), e.isSecondaryButtonDown());
        browser.forwardMouse(new java.awt.event.MouseEvent(browser.eventSource(), awtId, System.currentTimeMillis(), mods,
                (int) e.getX(), (int) e.getY(), (int) e.getScreenX(), (int) e.getScreenY(),
                Math.max(1, e.getClickCount()), e.isPopupTrigger(), button));
        e.consume();
    }

    private void sendKey(javafx.scene.input.KeyEvent e, int awtId) {
        // Les raccourcis des menus natifs (Ctrl+O, Ctrl+1…) restent à JavaFX, qui les relaie à React (§12).
        if (awtId == java.awt.event.KeyEvent.KEY_PRESSED && getScene() != null
                && getScene().getAccelerators().keySet().stream().anyMatch(k -> k.match(e))) {
            return;
        }
        boolean ctrl = e.isControlDown();
        boolean alt = e.isAltDown();
        int keyCode;
        char keyChar;
        if (awtId == java.awt.event.KeyEvent.KEY_TYPED) {
            String c = e.getCharacter();
            if (c == null || c.isEmpty() || c.equals(javafx.scene.input.KeyEvent.CHAR_UNDEFINED)) return;
            keyChar = c.charAt(0);
            // Caractères de contrôle (Retour arrière, Ctrl+lettre…) : déjà traités par l'appui de touche ;
            // les envoyer comme texte insérait des caractères parasites. Seul Entrée est conservé.
            if ((keyChar < 0x20 && keyChar != '\r') || keyChar == 0x7F) {
                e.consume();
                return;
            }
            // AltGr (clavier AZERTY : @ # { [ | \\ ^ ] }) est signalé par Windows comme Ctrl+Alt :
            // un caractère imprimable avec ces deux modificateurs est du texte, pas un raccourci.
            if (ctrl && alt) {
                ctrl = false;
                alt = false;
            }
            keyCode = java.awt.event.KeyEvent.VK_UNDEFINED;
        } else {
            // Les codes KeyCode JavaFX reprennent les codes virtuels AWT (VK_*).
            keyCode = e.getCode() == KeyCode.UNDEFINED ? java.awt.event.KeyEvent.VK_UNDEFINED : e.getCode().getCode();
            String t = e.getText();
            keyChar = t != null && !t.isEmpty() ? t.charAt(0) : java.awt.event.KeyEvent.CHAR_UNDEFINED;
        }
        int mods = awtModifiers(e.isShiftDown(), ctrl, alt, e.isMetaDown(), null, false, false, false);
        java.awt.event.KeyEvent awt = new java.awt.event.KeyEvent(browser.eventSource(), awtId, System.currentTimeMillis(), mods, keyCode, keyChar);
        if (awtId != java.awt.event.KeyEvent.KEY_TYPED) WindowsKeyboard.applyScancode(awt, keyCode);
        browser.forwardKey(awt);
        e.consume();
    }

    private static int awtModifiers(boolean shift, boolean ctrl, boolean alt, boolean meta, MouseButton changed,
                                    boolean primary, boolean middle, boolean secondary) {
        int m = 0;
        if (shift) m |= InputEvent.SHIFT_DOWN_MASK;
        if (ctrl) m |= InputEvent.CTRL_DOWN_MASK;
        if (alt) m |= InputEvent.ALT_DOWN_MASK;
        if (meta) m |= InputEvent.META_DOWN_MASK;
        if (primary) m |= InputEvent.BUTTON1_DOWN_MASK;
        if (middle) m |= InputEvent.BUTTON2_DOWN_MASK;
        if (secondary) m |= InputEvent.BUTTON3_DOWN_MASK;
        return m;
    }

    private static Cursor toFxCursor(int awtType) {
        return switch (awtType) {
            case java.awt.Cursor.HAND_CURSOR -> Cursor.HAND;
            case java.awt.Cursor.TEXT_CURSOR -> Cursor.TEXT;
            case java.awt.Cursor.CROSSHAIR_CURSOR -> Cursor.CROSSHAIR;
            case java.awt.Cursor.MOVE_CURSOR -> Cursor.MOVE;
            case java.awt.Cursor.WAIT_CURSOR -> Cursor.WAIT;
            case java.awt.Cursor.E_RESIZE_CURSOR, java.awt.Cursor.W_RESIZE_CURSOR -> Cursor.H_RESIZE;
            case java.awt.Cursor.N_RESIZE_CURSOR, java.awt.Cursor.S_RESIZE_CURSOR -> Cursor.V_RESIZE;
            default -> Cursor.DEFAULT;
        };
    }
}
