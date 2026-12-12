package com.basketverse.backend.realtime;

import com.basketverse.backend.common.ApiException;
import com.basketverse.backend.common.CurrentUser;
import com.basketverse.backend.team.Permission;
import com.basketverse.backend.team.TeamAccess;
import jakarta.websocket.CloseReason;
import jakarta.websocket.Endpoint;
import jakarta.websocket.EndpointConfig;
import jakarta.websocket.MessageHandler;
import jakarta.websocket.Session;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Canal WebSocket « /api/v1/realtime?ticket=… ». À l'ouverture, le ticket à usage unique identifie l'utilisateur ;
 * le client s'abonne ensuite à une équipe ({"type":"subscribe","teamId":…}) avec le contrôle de droits habituel
 * (membre de l'équipe ou administrateur). Le serveur répond {"type":"subscribed"} ou {"type":"error"}.
 */
public class RealtimeEndpoint extends Endpoint {

    static final int MAX_MESSAGE = 512;

    private final RealtimeTickets tickets;
    private final RealtimeHub hub;
    private final TeamAccess access;
    private final ObjectMapper json;

    public RealtimeEndpoint(RealtimeTickets tickets, RealtimeHub hub, TeamAccess access, ObjectMapper json) {
        this.tickets = tickets;
        this.hub = hub;
        this.access = access;
        this.json = json;
    }

    @Override
    public void onOpen(Session session, EndpointConfig config) {
        Map<String, List<String>> q = session.getRequestParameterMap();
        Optional<CurrentUser> user = tickets.consume(q.getOrDefault("ticket", List.of()).stream().findFirst().orElse(null));
        if (user.isEmpty()) {
            close(session, CloseReason.CloseCodes.VIOLATED_POLICY, "Ticket invalide ou expiré");
            return;
        }
        session.setMaxTextMessageBufferSize(MAX_MESSAGE);
        session.setMaxIdleTimeout(0);
        session.addMessageHandler(new MessageHandler.Whole<String>() {
            @Override
            public void onMessage(String text) {
                handle(session, user.get(), text);
            }
        });
    }

    private void handle(Session session, CurrentUser user, String text) {
        try {
            JsonNode n = json.readTree(text);
            String type = n.path("type").asText("");
            if (type.equals("ping")) {
                send(session, "{\"type\":\"pong\"}");
                return;
            }
            if (!type.equals("subscribe")) {
                send(session, "{\"type\":\"error\",\"code\":\"UNKNOWN_MESSAGE\"}");
                return;
            }
            UUID teamId = UUID.fromString(n.path("teamId").asText(""));
            access.require(user, teamId, Permission.TEAM_READ);
            hub.unsubscribe(session);
            hub.subscribe(teamId, session);
            send(session, "{\"type\":\"subscribed\",\"teamId\":\"" + teamId + "\"}");
        } catch (ApiException e) {
            send(session, "{\"type\":\"error\",\"code\":\"ACCESS_DENIED\"}");
        } catch (RuntimeException e) {
            send(session, "{\"type\":\"error\",\"code\":\"INVALID_MESSAGE\"}");
        }
    }

    @Override
    public void onClose(Session session, CloseReason reason) {
        hub.unsubscribe(session);
    }

    @Override
    public void onError(Session session, Throwable error) {
        hub.unsubscribe(session);
    }

    private static void send(Session s, String text) {
        if (s.isOpen()) s.getAsyncRemote().sendText(text);
    }

    private static void close(Session s, CloseReason.CloseCode code, String reason) {
        try {
            s.close(new CloseReason(code, reason));
        } catch (IOException ignored) {
            // déjà fermée
        }
    }
}
