package com.basketverse.backend.team;

import com.basketverse.backend.audit.AuditService;
import com.basketverse.backend.common.ApiException;
import com.basketverse.backend.common.CurrentUser;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Optional;
import java.util.UUID;

/**
 * Autorisation par rôle ET par équipe (§10), toujours vérifiée côté serveur.
 * Un utilisateur sans rattachement reçoit 403, que l'équipe existe ou non (pas de divulgation).
 */
@Service
public class TeamAccess {

    /** Droits effectifs de l'appelant sur une équipe. */
    public record Access(UUID teamId, boolean admin, TeamRole role, UUID ownPlayerId) {

        public boolean allows(Permission p) {
            return admin || (role != null && role.allows(p));
        }

        /** Un joueur ne voit que sa propre fiche ; l'encadrement voit l'effectif (R-05). */
        public boolean canReadPlayer(UUID playerId) {
            return allows(Permission.ROSTER_READ) || (ownPlayerId != null && ownPlayerId.equals(playerId));
        }
    }

    private final MembershipRepository memberships;
    private final TeamRepository teams;
    private final AuditService audit;

    public TeamAccess(MembershipRepository memberships, TeamRepository teams, AuditService audit) {
        this.memberships = memberships;
        this.teams = teams;
        this.audit = audit;
    }

    @Transactional(readOnly = true)
    public Access of(CurrentUser user, UUID teamId) {
        Optional<Membership> m = memberships.findByUserIdAndTeamId(user.id(), teamId);
        if (m.isEmpty() && !user.admin()) {
            denied(user, "team=" + teamId);
        }
        if (user.admin() && teams.findById(teamId).filter(t -> !t.isDeleted()).isEmpty()) {
            throw ApiException.notFound("TEAM_NOT_FOUND");
        }
        com.basketverse.backend.realtime.RealtimePublisher.touch(teamId);
        return new Access(teamId, user.admin(), m.map(Membership::getRole).orElse(null), m.map(Membership::getPlayerId).orElse(null));
    }

    public Access require(CurrentUser user, UUID teamId, Permission permission) {
        Access a = of(user, teamId);
        if (!a.allows(permission)) denied(user, "team=" + teamId + " permission=" + permission);
        return a;
    }

    /** Refus tracé dans le journal d'audit : toute tentative d'accès hors droits est visible (R-05). */
    public void denied(CurrentUser user, String detail) {
        audit.record(user.id(), "ACCESS_DENIED", null, detail);
        throw ApiException.forbidden("ACCESS_DENIED");
    }
}
