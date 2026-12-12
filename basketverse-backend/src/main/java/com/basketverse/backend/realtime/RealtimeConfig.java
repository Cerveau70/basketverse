package com.basketverse.backend.realtime;

import com.basketverse.backend.team.TeamAccess;
import jakarta.servlet.ServletContext;
import jakarta.websocket.Endpoint;
import jakarta.websocket.server.ServerContainer;
import jakarta.websocket.server.ServerEndpointConfig;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.SmartInitializingSingleton;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.ObjectMapper;

/**
 * Enregistre le canal temps réel auprès du conteneur WebSocket standard (Jakarta WebSocket, fourni par Tomcat) :
 * aucune bibliothèque supplémentaire. Sans conteneur (tests MockMvc), le canal n'est simplement pas exposé.
 */
@Configuration
public class RealtimeConfig implements SmartInitializingSingleton {

    public static final String PATH = "/api/v1/realtime";
    private static final Logger LOG = LoggerFactory.getLogger(RealtimeConfig.class);

    private final WebApplicationContext context;
    private final RealtimeTickets tickets;
    private final RealtimeHub hub;
    private final TeamAccess access;
    private final ObjectMapper json;

    public RealtimeConfig(WebApplicationContext context, RealtimeTickets tickets, RealtimeHub hub, TeamAccess access, ObjectMapper json) {
        this.context = context;
        this.tickets = tickets;
        this.hub = hub;
        this.access = access;
        this.json = json;
    }

    @Override
    public void afterSingletonsInstantiated() {
        ServletContext sc = context.getServletContext();
        Object container = sc == null ? null : sc.getAttribute(ServerContainer.class.getName());
        if (!(container instanceof ServerContainer server)) {
            LOG.info("Conteneur WebSocket absent : canal temps réel non exposé");
            return;
        }
        ServerEndpointConfig cfg = ServerEndpointConfig.Builder.create(RealtimeEndpoint.class, PATH)
                .configurator(new ServerEndpointConfig.Configurator() {
                    @Override
                    public <T> T getEndpointInstance(Class<T> type) {
                        Endpoint e = new RealtimeEndpoint(tickets, hub, access, json);
                        return type.cast(e);
                    }
                }).build();
        try {
            server.addEndpoint(cfg);
            LOG.info("Canal temps réel : {}", PATH);
        } catch (jakarta.websocket.DeploymentException e) {
            throw new IllegalStateException("Canal temps réel impossible à déclarer", e);
        }
    }
}
