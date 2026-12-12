package com.basketverse.backend.realtime;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.util.LinkedHashSet;
import java.util.Set;
import java.util.UUID;

/**
 * Publication automatique : toute écriture réussie (POST, PUT, PATCH, DELETE terminés sans erreur) qui a passé
 * le contrôle d'accès d'une équipe (TeamAccess) signale un changement aux abonnés de cette équipe. Aucun module
 * n'a à le faire lui-même ; la transaction est déjà validée quand le message part.
 */
@Configuration
public class RealtimePublisher implements WebMvcConfigurer, HandlerInterceptor {

    private static final String TEAMS = RealtimePublisher.class.getName() + ".teams";
    private final RealtimeHub hub;

    public RealtimePublisher(RealtimeHub hub) {
        this.hub = hub;
    }

    /** Appelé par TeamAccess : l'équipe concernée par la requête en cours. */
    @SuppressWarnings("unchecked")
    public static void touch(UUID teamId) {
        RequestAttributes attrs = RequestContextHolder.getRequestAttributes();
        if (attrs == null || teamId == null) return;
        Set<UUID> teams = (Set<UUID>) attrs.getAttribute(TEAMS, RequestAttributes.SCOPE_REQUEST);
        if (teams == null) {
            teams = new LinkedHashSet<>();
            attrs.setAttribute(TEAMS, teams, RequestAttributes.SCOPE_REQUEST);
        }
        teams.add(teamId);
    }

    /** Domaine modifié d'après l'adresse : /api/v1/teams/{id}/games → games, /api/v1/game-events/… → game-events. */
    static String topic(String path) {
        String p = path.startsWith("/api/v1/") ? path.substring("/api/v1/".length()) : path;
        String[] s = p.split("/");
        if (s.length >= 3 && s[0].equals("teams")) return s[2];
        return s.length > 0 && !s[0].isEmpty() ? s[0] : "team";
    }

    static boolean mutating(String method) {
        return switch (method) {
            case "POST", "PUT", "PATCH", "DELETE" -> true;
            default -> false;
        };
    }

    @Override
    @SuppressWarnings("unchecked")
    public void afterCompletion(HttpServletRequest req, HttpServletResponse res, Object handler, Exception ex) {
        if (ex != null || res.getStatus() >= 400 || !mutating(req.getMethod())) return;
        String path = req.getRequestURI();
        if (path.startsWith("/api/v1/auth/") || path.startsWith("/api/v1/realtime")) return;
        Object teams = req.getAttribute(TEAMS);
        if (!(teams instanceof Set<?> set)) return;
        String topic = topic(path);
        for (Object t : set) hub.publish((UUID) t, topic);
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(this).addPathPatterns("/api/v1/**");
    }
}
