package com.basketverse.backend.team;

import com.basketverse.backend.common.CurrentUser;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Set;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/teams")
public class TeamController {

    public record SportRef(String code, int version, String name) {}

    /** Équipe vue par l'appelant : son rôle et ses droits effectifs (l'interface s'adapte sans règle locale). */
    public record TeamView(UUID id, String name, String category, String season, SportRef sport,
                           TeamRole role, Set<Permission> permissions, UUID playerId, AppRef app) {}

    /** Application générée à laquelle l'équipe appartient (F-GEN-04) : nom, couleur, modules visibles. */
    public record AppRef(UUID id, String name, String accentColor, List<String> modules) {}

    private final MembershipRepository memberships;
    private final TeamRepository teams;
    private final TeamAccess access;
    private final com.basketverse.backend.generator.GeneratedAppRepository apps;
    private final tools.jackson.databind.ObjectMapper json;

    public TeamController(MembershipRepository memberships, TeamRepository teams, TeamAccess access,
                          com.basketverse.backend.generator.GeneratedAppRepository apps, tools.jackson.databind.ObjectMapper json) {
        this.memberships = memberships;
        this.teams = teams;
        this.access = access;
        this.apps = apps;
        this.json = json;
    }

    /** Équipes de l'utilisateur connecté (toutes pour un administrateur). */
    @GetMapping
    @Transactional(readOnly = true)
    public List<TeamView> mine() {
        CurrentUser me = CurrentUser.get();
        if (me.admin()) {
            return teams.findByDeletedAtIsNullOrderByNameAsc().stream()
                    .map(t -> view(t, null, Set.of(Permission.values()), null)).toList();
        }
        return memberships.findByUserId(me.id()).stream()
                .filter(m -> !m.getTeam().isDeleted())
                .map(m -> view(m.getTeam(), m.getRole(), m.getRole().permissions(), m.getPlayerId()))
                .toList();
    }

    @GetMapping("/{teamId}")
    @Transactional(readOnly = true)
    public TeamView one(@PathVariable UUID teamId) {
        TeamAccess.Access a = access.require(CurrentUser.get(), teamId, Permission.TEAM_READ);
        Team t = teams.findById(teamId).orElseThrow();
        Set<Permission> perms = a.admin() ? Set.of(Permission.values()) : a.role().permissions();
        return view(t, a.role(), perms, a.ownPlayerId());
    }

    TeamView view(Team t, TeamRole role, Set<Permission> perms, UUID playerId) {
        var sp = t.getSportProfile();
        return new TeamView(t.getId(), t.getName(), t.getCategory(), t.getSeason(),
                new SportRef(sp.getCode(), sp.getVersion(), sp.getName()), role, perms, playerId, app(t.getId()));
    }

    private AppRef app(UUID teamId) {
        return apps.findFirstByTeamId(teamId).map(a -> {
            var c = json.readTree(a.getConfig());
            List<String> modules = new java.util.ArrayList<>();
            c.path("modules").forEach(m -> modules.add(m.asText()));
            return new AppRef(a.getId(), a.getName(), c.path("accentColor").asText(null), modules);
        }).orElse(null);
    }
}
