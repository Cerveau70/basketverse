package com.basketverse.desktop;

import javafx.application.Application;

/**
 * Point d'entrée hors sous-classe d'Application : permet de lancer depuis le classpath
 * (exec:java, jar, installateur jpackage) sans configuration de modules JavaFX.
 */
public final class Launcher {

    private Launcher() {
    }

    public static void main(String[] args) {
        // JCEF et JavaFX partagent AWT : jamais en mode headless dans l'application.
        System.setProperty("java.awt.headless", "false");
        Application.launch(BasketverseApp.class, args);
    }
}
