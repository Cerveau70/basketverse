package com.basketverse.desktop.cef;

import com.sun.jna.Library;
import com.sun.jna.Native;

import java.awt.event.KeyEvent;
import java.lang.reflect.Field;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Correctif clavier Windows pour JCEF en rendu hors écran.
 *
 * <p>Sous Windows, JCEF ne lit pas {@code getKeyCode()} : il recalcule la touche à partir du champ
 * privé {@code KeyEvent.scancode} ({@code MapVirtualKey(scancode, MAPVK_VSC_TO_VK)}). Les événements
 * synthétiques construits depuis JavaFX ont un scancode nul : Retour arrière, Suppr, flèches, Entrée
 * ou Ctrl+C n'arrivaient donc pas à Chromium (constaté sur le poste du projet, clavier AZERTY).</p>
 *
 * <p>Le scancode est obtenu par {@code MapVirtualKeyW(vk, MAPVK_VK_TO_VSC)}, selon la disposition du
 * clavier active (AZERTY, QWERTY…) ; à défaut, une table des touches de contrôle prend le relais.</p>
 */
final class WindowsKeyboard {

    private static final boolean WINDOWS = System.getProperty("os.name", "").toLowerCase(Locale.ROOT).contains("win");
    private static final int MAPVK_VK_TO_VSC = 0;

    /** Touches de contrôle : positions indépendantes de la disposition (jeu de scancodes 1). */
    private static final Map<Integer, Integer> FALLBACK = Map.ofEntries(
            Map.entry(KeyEvent.VK_ESCAPE, 0x01), Map.entry(KeyEvent.VK_BACK_SPACE, 0x0E), Map.entry(KeyEvent.VK_TAB, 0x0F),
            Map.entry(KeyEvent.VK_ENTER, 0x1C), Map.entry(KeyEvent.VK_CONTROL, 0x1D), Map.entry(KeyEvent.VK_SHIFT, 0x2A),
            Map.entry(KeyEvent.VK_ALT, 0x38), Map.entry(KeyEvent.VK_SPACE, 0x39), Map.entry(KeyEvent.VK_CAPS_LOCK, 0x3A),
            Map.entry(KeyEvent.VK_HOME, 0x47), Map.entry(KeyEvent.VK_UP, 0x48), Map.entry(KeyEvent.VK_PAGE_UP, 0x49),
            Map.entry(KeyEvent.VK_LEFT, 0x4B), Map.entry(KeyEvent.VK_RIGHT, 0x4D), Map.entry(KeyEvent.VK_END, 0x4F),
            Map.entry(KeyEvent.VK_DOWN, 0x50), Map.entry(KeyEvent.VK_PAGE_DOWN, 0x51), Map.entry(KeyEvent.VK_INSERT, 0x52),
            Map.entry(KeyEvent.VK_DELETE, 0x53),
            Map.entry(KeyEvent.VK_F1, 0x3B), Map.entry(KeyEvent.VK_F2, 0x3C), Map.entry(KeyEvent.VK_F3, 0x3D), Map.entry(KeyEvent.VK_F4, 0x3E),
            Map.entry(KeyEvent.VK_F5, 0x3F), Map.entry(KeyEvent.VK_F6, 0x40), Map.entry(KeyEvent.VK_F7, 0x41), Map.entry(KeyEvent.VK_F8, 0x42),
            Map.entry(KeyEvent.VK_F9, 0x43), Map.entry(KeyEvent.VK_F10, 0x44), Map.entry(KeyEvent.VK_F11, 0x57), Map.entry(KeyEvent.VK_F12, 0x58));

    /** Interface minimale vers user32.dll. */
    private interface User32 extends Library {
        int MapVirtualKeyW(int code, int mapType);
    }

    private static final Map<Integer, Integer> CACHE = new ConcurrentHashMap<>();
    private static final User32 USER32 = WINDOWS ? loadUser32() : null;
    private static final Field SCANCODE = WINDOWS ? scancodeField() : null;

    private WindowsKeyboard() {
    }

    static boolean isWindows() {
        return WINDOWS;
    }

    /** Scancode de la touche virtuelle {@code vk} selon la disposition active ; 0 si inconnu. */
    static int scancode(int vk) {
        if (vk == KeyEvent.VK_UNDEFINED) return 0;
        return CACHE.computeIfAbsent(vk, k -> {
            int fromWindows = 0;
            if (USER32 != null) {
                try {
                    fromWindows = USER32.MapVirtualKeyW(toWin32(k), MAPVK_VK_TO_VSC);
                } catch (Throwable ignored) {
                    // table de repli
                }
            }
            return fromWindows != 0 ? fromWindows : FALLBACK.getOrDefault(k, 0);
        });
    }

    /** Renseigne le champ privé lu par JCEF sous Windows (sans effet ailleurs). */
    static void applyScancode(KeyEvent e, int vk) {
        if (SCANCODE == null) return;
        try {
            SCANCODE.setLong(e, scancode(vk));
        } catch (IllegalAccessException ignored) {
            // --add-opens absent : comportement JCEF d'origine
        }
    }

    /** Codes AWT et Win32 diffèrent pour quelques touches. */
    static int toWin32(int awtVk) {
        return switch (awtVk) {
            case KeyEvent.VK_DELETE -> 0x2E;
            case KeyEvent.VK_INSERT -> 0x2D;
            case KeyEvent.VK_ENTER -> 0x0D;
            case KeyEvent.VK_COMMA -> 0xBC;
            case KeyEvent.VK_PERIOD -> 0xBE;
            case KeyEvent.VK_MINUS -> 0xBD;
            case KeyEvent.VK_EQUALS -> 0xBB;
            case KeyEvent.VK_SEMICOLON -> 0xBA;
            case KeyEvent.VK_SLASH -> 0xBF;
            case KeyEvent.VK_BACK_SLASH -> 0xDC;
            case KeyEvent.VK_OPEN_BRACKET -> 0xDB;
            case KeyEvent.VK_CLOSE_BRACKET -> 0xDD;
            case KeyEvent.VK_QUOTE -> 0xDE;
            case KeyEvent.VK_BACK_QUOTE -> 0xC0;
            default -> awtVk;
        };
    }

    private static User32 loadUser32() {
        try {
            return Native.load("user32", User32.class);
        } catch (Throwable t) {
            System.getLogger("basketverse.keyboard").log(System.Logger.Level.WARNING, "user32 indisponible, table de repli utilisée", t);
            return null;
        }
    }

    private static Field scancodeField() {
        try {
            Field f = KeyEvent.class.getDeclaredField("scancode");
            f.setAccessible(true); // nécessite --add-opens java.desktop/java.awt.event=ALL-UNNAMED
            return f;
        } catch (Throwable t) {
            System.getLogger("basketverse.keyboard").log(System.Logger.Level.WARNING, "KeyEvent.scancode inaccessible", t);
            return null;
        }
    }
}
