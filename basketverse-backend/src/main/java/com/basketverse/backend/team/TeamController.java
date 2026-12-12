package com.basketverse.backend.team;

import com.basketverse.backend.common.ApiException;
import com.basketverse.backend.common.CurrentUser;
import com.basketverse.backend.storage.FileStorage;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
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
                           TeamRole role, Set<Permission> permissions, UUID playerId, AppRef app, boolean hasLogo) {}

    /** Application générée à laquelle l'équipe appartient (F-GEN-04) : nom, couleur, modules visibles. */
    public record AppRef(UUID id, String name, String accentColor, List<String> modules) {}

    private final MembershipRepository memberships;
    private final TeamRepository teams;
    private final TeamAccess access;
    private final com.basketverse.backend.generator.GeneratedAppRepository apps;
    private final tools.jackson.databind.ObjectMapper json;
    private final FileStorage storage;

    public TeamController(MembershipRepository memberships, TeamRepository teams, TeamAccess access,
                          com.basketverse.backend.generator.GeneratedAppRepository apps, tools.jackson.databind.ObjectMapper json,
                          FileStorage storage) {
        this.storage = storage;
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
                new SportRef(sp.getCode(), sp.getVersion(), sp.getName()), role, perms, playerId, app(t.getId()), t.getLogoPath() != null);
    }

    // ------------------------------------------------------------------ Logo de l'équipe

    @GetMapping("/{teamId}/logo")
    @Transactional(readOnly = true)
    public ResponseEntity<byte[]> logo(@PathVariable UUID teamId) {
        access.require(CurrentUser.get(), teamId, Permission.TEAM_READ);
        Team t = teams.findById(teamId).filter(x -> !x.isDeleted()).orElseThrow(() -> ApiException.notFound("TEAM_NOT_FOUND"));
        if (t.getLogoPath() == null) throw ApiException.notFound("LOGO_NOT_FOUND");
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(t.getLogoType()))
                .cacheControl(CacheControl.noCache().cachePrivate())
                .header("X-Content-Type-Options", "nosniff")
                .body(storage.read(t.getLogoPath()));
    }

    /** Logo : corps brut de l'image (JPEG, PNG ou WebP, 2 Mo au plus), type vérifié par signature. */
    @PutMapping(path = "/{teamId}/logo", consumes = {MediaType.IMAGE_JPEG_VALUE, MediaType.IMAGE_PNG_VALUE, "image/webp"})
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void putLogo(@PathVariable UUID teamId, @RequestBody byte[] image) {
        access.require(CurrentUser.get(), teamId, Permission.MEMBERS_MANAGE);
        Team t = teams.findById(teamId).filter(x -> !x.isDeleted()).orElseThrow(() -> ApiException.notFound("TEAM_NOT_FOUND"));
        setLogo(t, image);
    }

    @DeleteMapping("/{teamId}/logo")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void deleteLogo(@PathVariable UUID teamId) {
        access.require(CurrentUser.get(), teamId, Permission.MEMBERS_MANAGE);
        Team t = teams.findById(teamId).filter(x -> !x.isDeleted()).orElseThrow(() -> ApiException.notFound("TEAM_NOT_FOUND"));
        if (t.getLogoPath() == null) return;
        storage.delete(t.getLogoPath());
        t.setLogo(null, null);
    }

    /** Range l'image et remplace l'ancien logo. */
    private void setLogo(Team t, byte[] image) {
        FileStorage.StoredImage img = storage.saveImage("logos", image);
        String old = t.getLogoPath();
        t.setLogo(img.path(), img.contentType());
        teams.save(t);
        if (old != null) storage.delete(old);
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
