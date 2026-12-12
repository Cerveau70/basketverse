package com.basketverse.backend.realtime;

import com.basketverse.backend.common.CurrentUser;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

/** Délivre un ticket de connexion au canal temps réel et l'adresse WebSocket à utiliser. */
@RestController
public class RealtimeController {

    public record Ticket(String ticket, String url, long expiresInMs) {}

    private final RealtimeTickets tickets;

    public RealtimeController(RealtimeTickets tickets) {
        this.tickets = tickets;
    }

    /**
     * L'adresse reprend l'hôte de la requête : derrière le serveur de développement (Vite), c'est le relais qui
     * transmet le WebSocket ; derrière le relais local du desktop, c'est le backend lui-même, joint directement.
     */
    @PostMapping("/api/v1/realtime/ticket")
    public Ticket ticket(HttpServletRequest req) {
        String scheme = req.isSecure() || "https".equalsIgnoreCase(req.getHeader("X-Forwarded-Proto")) ? "wss" : "ws";
        String host = req.getHeader("Host");
        if (host == null || !host.matches("[A-Za-z0-9.\\-:\\[\\]]{1,255}")) host = req.getServerName() + ":" + req.getServerPort();
        String t = tickets.issue(CurrentUser.get());
        return new Ticket(t, scheme + "://" + host + RealtimeConfig.PATH + "?ticket=" + t, RealtimeTickets.TTL_MS);
    }
}
