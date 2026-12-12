package com.basketverse.backend.realtime;

import com.basketverse.backend.common.CurrentUser;
import org.springframework.stereotype.Component;

import java.security.SecureRandom;
import java.time.Clock;
import java.util.Base64;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Tickets de connexion au canal temps réel : à usage unique, valables 30 s, délivrés par l'API authentifiée.
 * Le jeton de session ne passe jamais dans une URL de WebSocket (journaux, historique).
 */
@Component
public class RealtimeTickets {

    static final long TTL_MS = 30_000;
    private record Entry(CurrentUser user, long expiresAt) {}

    private final SecureRandom random = new SecureRandom();
    private final Map<String, Entry> tickets = new ConcurrentHashMap<>();
    private final Clock clock;

    public RealtimeTickets() {
        this(Clock.systemUTC());
    }

    RealtimeTickets(Clock clock) {
        this.clock = clock;
    }

    public String issue(CurrentUser user) {
        long now = clock.millis();
        tickets.values().removeIf(e -> e.expiresAt() < now);
        byte[] b = new byte[24];
        random.nextBytes(b);
        String t = Base64.getUrlEncoder().withoutPadding().encodeToString(b);
        tickets.put(t, new Entry(user, now + TTL_MS));
        return t;
    }

    /** Consomme le ticket : valable une seule fois, avant son expiration. */
    public Optional<CurrentUser> consume(String ticket) {
        if (ticket == null) return Optional.empty();
        Entry e = tickets.remove(ticket);
        if (e == null || e.expiresAt() < clock.millis()) return Optional.empty();
        return Optional.of(e.user());
    }
}
