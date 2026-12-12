package com.basketverse.backend.realtime;

import jakarta.websocket.Session;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Diffusion des changements aux tableaux de bord ouverts (feuille de route, phase 6b : « tableau de bord temps réel
 * via WebSocket »). Le message ne contient aucune donnée métier : seulement l'équipe et le domaine modifié ; le
 * client recharge ce qu'il affiche par l'API REST, avec ses droits habituels.
 */
@Component
public class RealtimeHub {

    private static final Logger LOG = LoggerFactory.getLogger(RealtimeHub.class);

    private final Map<UUID, Set<Session>> byTeam = new ConcurrentHashMap<>();
    private final ObjectMapper json;

    public RealtimeHub(ObjectMapper json) {
        this.json = json;
    }

    public void subscribe(UUID teamId, Session s) {
        byTeam.computeIfAbsent(teamId, k -> ConcurrentHashMap.newKeySet()).add(s);
    }

    public void unsubscribe(Session s) {
        byTeam.values().forEach(set -> set.remove(s));
    }

    int subscribers(UUID teamId) {
        return byTeam.getOrDefault(teamId, Set.of()).size();
    }

    /** Signale un changement dans une équipe : `topic` = domaine (games, players, evaluations…). */
    public void publish(UUID teamId, String topic) {
        Set<Session> sessions = byTeam.get(teamId);
        if (sessions == null || sessions.isEmpty()) return;
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("type", "changed");
        m.put("teamId", teamId.toString());
        m.put("topic", topic);
        m.put("at", Instant.now().toString());
        String text = json.writeValueAsString(m);
        for (Session s : sessions) {
            if (!s.isOpen()) {
                sessions.remove(s);
                continue;
            }
            try {
                s.getAsyncRemote().sendText(text);
            } catch (RuntimeException e) {
                LOG.debug("Envoi temps réel impossible : {}", e.getMessage());
                sessions.remove(s);
            }
        }
    }
}
