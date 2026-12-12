package com.basketverse.desktop.bridge;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;

import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.function.Predicate;
import java.util.regex.Pattern;

/**
 * Point d'entrée unique des messages React → JavaFX (contrat v1, §8).
 *
 * <ul>
 *   <li>enveloppe validée (version, identifiant de corrélation, type, charge utile) ;</li>
 *   <li>origine vérifiée : seule l'origine du frontend de l'application est acceptée ;</li>
 *   <li>liste blanche : toute commande absente est rejetée et journalisée ;</li>
 *   <li>commande validée par le schéma partagé (contracts/bridge/bridge.schema.json) ;</li>
 *   <li>réponse validée elle aussi avant envoi : rien d'autre que le contrat ne sort vers React ;</li>
 *   <li>délai d'expiration et erreurs normalisées.</li>
 * </ul>
 *
 * <p>Ne dépend pas de JCEF : testable sans Chromium.</p>
 */
public final class BridgeDispatcher {

    public static final int VERSION = 1;
    /** Liste blanche — doit rester identique à BridgeCommand dans contracts/bridge/bridge.schema.json. */
    public static final Set<String> WHITELIST = Set.of(
            "file.open", "video.import", "export.save", "video.export", "notify.show", "prefs.get", "prefs.set", "app.info");

    private static final Pattern ID = Pattern.compile("^[A-Za-z0-9-]{8,64}$");
    private static final long DEFAULT_TIMEOUT_MS = 15_000;
    private static final long MAX_TIMEOUT_MS = 600_000;
    private static final int MAX_MESSAGE_CHARS = 72 * 1024 * 1024;

    /** Traitement d'une commande ; reçoit la charge utile validée et renvoie la réponse. */
    @FunctionalInterface
    public interface Handler {
        CompletableFuture<JsonNode> handle(JsonNode payload);
    }

    /** Erreur métier du pont, renvoyée telle quelle à React. */
    public static final class BridgeException extends RuntimeException {
        private final String code;

        public BridgeException(String code, String message) {
            super(message);
            this.code = code;
        }

        public String code() {
            return code;
        }
    }

    private final ObjectMapper json = new ObjectMapper();
    private final Map<String, Handler> handlers;
    private final Predicate<String> trustedOrigin;
    private final BridgeAuditLog audit;
    private final BridgeSchemaValidator schema;

    public BridgeDispatcher(Map<String, Handler> handlers, Predicate<String> trustedOrigin, BridgeAuditLog audit) {
        this(handlers, trustedOrigin, audit, BridgeSchemaValidator.fromClasspath());
    }

    public BridgeDispatcher(Map<String, Handler> handlers, Predicate<String> trustedOrigin, BridgeAuditLog audit,
                            BridgeSchemaValidator schema) {
        for (String type : handlers.keySet()) {
            if (!WHITELIST.contains(type)) {
                throw new IllegalArgumentException("Gestionnaire hors liste blanche : " + type);
            }
        }
        this.handlers = Map.copyOf(handlers);
        this.trustedOrigin = Objects.requireNonNull(trustedOrigin);
        this.audit = Objects.requireNonNull(audit);
        this.schema = Objects.requireNonNull(schema);
    }

    /**
     * Traite une requête brute. Le futur est toujours complété normalement avec une réponse
     * JSON ; {@link Reply#ok()} indique s'il faut appeler success ou failure côté JCEF.
     */
    public CompletableFuture<Reply> dispatch(String raw, String frameUrl) {
        String id = "unknown-id";
        String type = "?";
        try {
            if (!trustedOrigin.test(frameUrl)) {
                throw new BridgeException("UNKNOWN_COMMAND", "Origine non autorisée");
            }
            if (raw == null || raw.length() > MAX_MESSAGE_CHARS) {
                throw new BridgeException("INVALID_PAYLOAD", "Message absent ou trop volumineux");
            }
            JsonNode msg = json.readTree(raw);
            if (msg == null || !msg.isObject()) throw new BridgeException("INVALID_PAYLOAD", "Enveloppe JSON attendue");

            JsonNode idNode = msg.get("id");
            if (idNode != null && idNode.isTextual() && ID.matcher(idNode.asText()).matches()) id = idNode.asText();
            else throw new BridgeException("INVALID_PAYLOAD", "Identifiant de corrélation invalide");

            if (!msg.path("v").isInt() || msg.get("v").asInt() != VERSION) {
                throw new BridgeException("UNSUPPORTED_VERSION", "Version de contrat attendue : " + VERSION);
            }
            if (!"command".equals(msg.path("kind").asText())) {
                throw new BridgeException("INVALID_PAYLOAD", "kind doit valoir « command »");
            }
            type = msg.path("type").asText("?");
            if (!WHITELIST.contains(type) || !handlers.containsKey(type)) {
                throw new BridgeException("UNKNOWN_COMMAND", "Commande non déclarée : " + sanitize(type));
            }
            JsonNode payload = msg.get("payload");
            if (payload == null || !payload.isObject()) throw new BridgeException("INVALID_PAYLOAD", "payload doit être un objet");
            List<String> violations = schema.validate(msg, "#/$defs/CommandMessage");
            if (!violations.isEmpty()) {
                throw new BridgeException("INVALID_PAYLOAD", "Message non conforme au contrat : " + violations.get(0));
            }

            long timeout = Math.min(MAX_TIMEOUT_MS, Math.max(100, msg.path("timeoutMs").asLong(DEFAULT_TIMEOUT_MS)));
            final String fId = id;
            final String fType = type;
            audit.accepted(fId, fType);
            return handlers.get(type).handle(payload)
                    .orTimeout(timeout, TimeUnit.MILLISECONDS)
                    .handle((result, error) -> {
                        if (error == null) {
                            ObjectNode reply = successNode(fId, fType, result);
                            List<String> invalid = schema.validate(reply, "#/$defs/ReplyMessage");
                            if (!invalid.isEmpty()) {
                                // Défaut de l'application, jamais de la page : on bloque la réponse plutôt que de la laisser fuir.
                                audit.internalError(fId, fType, new IllegalStateException("Réponse hors contrat : " + invalid));
                                return failure(fId, fType, "INTERNAL", "Erreur interne");
                            }
                            return Reply.ok(reply.toString());
                        }
                        Throwable cause = error instanceof CompletionException && error.getCause() != null ? error.getCause() : error;
                        if (cause instanceof TimeoutException) return failure(fId, fType, "TIMEOUT", "Délai dépassé");
                        if (cause instanceof BridgeException be) return failure(fId, fType, be.code(), be.getMessage());
                        audit.internalError(fId, fType, cause);
                        return failure(fId, fType, "INTERNAL", "Erreur interne");
                    });
        } catch (BridgeException e) {
            return CompletableFuture.completedFuture(failure(id, type, e.code(), e.getMessage()));
        } catch (Exception e) {
            return CompletableFuture.completedFuture(failure(id, type, "INVALID_PAYLOAD", "JSON illisible"));
        }
    }

    private Reply failure(String id, String type, String code, String message) {
        audit.rejected(id, sanitize(type), code, message);
        ObjectNode reply = envelope(id, "bridge.error");
        ObjectNode err = reply.putObject("error");
        err.put("code", code);
        err.put("message", message);
        return Reply.error(reply.toString());
    }

    private ObjectNode successNode(String id, String type, JsonNode payload) {
        ObjectNode reply = envelope(id, replyType(type));
        reply.set("payload", payload == null ? JsonNodeFactory.instance.objectNode() : payload);
        return reply;
    }

    private ObjectNode envelope(String id, String type) {
        ObjectNode n = json.createObjectNode();
        n.put("v", VERSION);
        n.put("id", id);
        n.put("kind", "reply");
        n.put("type", type);
        return n;
    }

    private static String replyType(String command) {
        return switch (command) {
            case "file.open" -> "file.selected";
            case "video.import" -> "video.imported";
            case "export.save" -> "export.done";
            case "video.export" -> "video.exported";
            case "notify.show" -> "notify.shown";
            case "prefs.get" -> "prefs.value";
            case "prefs.set" -> "prefs.changed";
            default -> command;
        };
    }

    /** Empêche l'injection dans les journaux (types arbitraires venant de la page). */
    static String sanitize(String s) {
        if (s == null) return "?";
        String clean = s.replaceAll("[^A-Za-z0-9._-]", "_");
        return clean.length() > 64 ? clean.substring(0, 64) : clean;
    }

    /** Réponse sérialisée à renvoyer à JCEF. */
    public record Reply(boolean ok, String json) {
        static Reply ok(String json) {
            return new Reply(true, json);
        }

        static Reply error(String json) {
            return new Reply(false, json);
        }
    }
}
