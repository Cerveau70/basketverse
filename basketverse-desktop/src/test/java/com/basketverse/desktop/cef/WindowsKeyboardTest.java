package com.basketverse.desktop.cef;

import org.junit.jupiter.api.Test;

import java.awt.event.KeyEvent;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** Scancodes lus par JCEF sous Windows : la table de repli couvre les touches d'édition et de navigation. */
class WindowsKeyboardTest {

    @Test
    void touches_de_controle_couvertes_par_la_table_de_repli() {
        if (WindowsKeyboard.isWindows()) return; // sous Windows, la valeur vient de MapVirtualKeyW
        assertEquals(0x0E, WindowsKeyboard.scancode(KeyEvent.VK_BACK_SPACE));
        assertEquals(0x53, WindowsKeyboard.scancode(KeyEvent.VK_DELETE));
        assertEquals(0x1C, WindowsKeyboard.scancode(KeyEvent.VK_ENTER));
        assertEquals(0x4B, WindowsKeyboard.scancode(KeyEvent.VK_LEFT));
        assertEquals(0x0F, WindowsKeyboard.scancode(KeyEvent.VK_TAB));
        assertEquals(0, WindowsKeyboard.scancode(KeyEvent.VK_UNDEFINED));
    }

    @Test
    void codes_awt_convertis_en_codes_win32() {
        assertEquals(0x2E, WindowsKeyboard.toWin32(KeyEvent.VK_DELETE));
        assertEquals(0x0D, WindowsKeyboard.toWin32(KeyEvent.VK_ENTER));
        assertEquals(0xBC, WindowsKeyboard.toWin32(KeyEvent.VK_COMMA));
        assertEquals(KeyEvent.VK_A, WindowsKeyboard.toWin32(KeyEvent.VK_A));
        assertEquals(KeyEvent.VK_BACK_SPACE, WindowsKeyboard.toWin32(KeyEvent.VK_BACK_SPACE));
    }
}
