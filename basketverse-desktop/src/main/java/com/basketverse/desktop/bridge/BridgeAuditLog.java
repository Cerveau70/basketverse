package com.basketverse.desktop.bridge;

import java.lang.System.Logger;
import java.lang.System.Logger.Level;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * Journal des échanges du pont (§8.2 : « toute autre commande est rejetée et journalisée »).
 * Garde aussi les derniers rejets en mémoire pour les tests et le futur écran de diagnostic.
 */
public class BridgeAuditLog {

    public record Rejection(String id, String type, String code, String message) {}

    private static final Logger LOG = System.getLogger("basketverse.bridge");
    private final List<Rejection> recentRejections = new CopyOnWriteArrayList<>();

    public void accepted(String id, String type) {
        LOG.log(Level.DEBUG, "pont · accepté id={0} type={1}", id, type);
    }

    public void rejected(String id, String type, String code, String message) {
        LOG.log(Level.WARNING, "pont · REJETÉ id={0} type={1} code={2} motif={3}", id, type, code, message);
        recentRejections.add(new Rejection(id, type, code, message));
        if (recentRejections.size() > 200) recentRejections.remove(0);
    }

    public void internalError(String id, String type, Throwable error) {
        LOG.log(Level.ERROR, "pont · erreur interne id=" + id + " type=" + type, error);
    }

    public List<Rejection> recentRejections() {
        return List.copyOf(recentRejections);
    }
}
