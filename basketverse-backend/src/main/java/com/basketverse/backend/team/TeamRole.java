package com.basketverse.backend.team;

import java.util.EnumSet;
import java.util.Set;

import static com.basketverse.backend.team.Permission.*;

/**
 * Rôles par équipe et droits associés (§4). Matrice unique, côté serveur : React et JavaFX
 * ne font qu'afficher ce que l'API leur renvoie (§7.1).
 */
public enum TeamRole {

    /** Accès complet à son équipe. */
    HEAD_COACH(EnumSet.of(TEAM_READ, ROSTER_READ, ROSTER_WRITE, MEMBERS_MANAGE, TACTICS_WRITE, SESSIONS_WRITE,
            MATCHES_WRITE, ROTATIONS_WRITE, EVALUATIONS_WRITE, PHYSICAL_EVALUATIONS_WRITE, UNAVAILABILITY_WRITE, MEDIA_WRITE)),

    /** Tactique, séances, matchs en lecture/écriture ; pas de gestion des utilisateurs. */
    ASSISTANT_COACH(EnumSet.of(TEAM_READ, ROSTER_READ, TACTICS_WRITE, SESSIONS_WRITE, MATCHES_WRITE, MEDIA_WRITE)),

    /** Évaluations physiques, séances de préparation physique, indisponibilités. */
    PHYSICAL_TRAINER(EnumSet.of(TEAM_READ, ROSTER_READ, PHYSICAL_EVALUATIONS_WRITE, SESSIONS_WRITE, UNAVAILABILITY_WRITE, MEDIA_WRITE)),

    /** Uniquement ses propres données (vérifié fiche par fiche, R-05). */
    PLAYER(EnumSet.of(TEAM_READ));

    private final Set<Permission> permissions;

    TeamRole(Set<Permission> permissions) {
        this.permissions = permissions;
    }

    public boolean allows(Permission p) {
        return permissions.contains(p);
    }

    public Set<Permission> permissions() {
        return EnumSet.copyOf(permissions);
    }
}
