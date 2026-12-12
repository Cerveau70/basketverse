package com.basketverse.backend.tactic;

import com.basketverse.backend.common.ApiException;
import com.basketverse.backend.common.CurrentUser;
import com.basketverse.backend.team.Permission;
import com.basketverse.backend.team.Team;
import com.basketverse.backend.team.TeamAccess;
import com.basketverse.backend.team.TeamRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Tableau tactique (F-TAC-04 à 06) : systèmes d'une équipe et de leurs étapes animées.
 * Lecture : tout membre de l'équipe (TEAM_READ) ; écriture : TACTICS_WRITE (entraîneurs). Les systèmes livrés
 * de la bibliothèque (sans équipe) se lisent par tout utilisateur connecté et ne se modifient que par duplication.
 */
@RestController
public class TacticController {

    public record TacticSummary(UUID id, UUID teamId, String name, TacticSystem.Category category, String family,
                                TacticSystem.CourtMode courtMode, int stepCount, int totalDurationMs, Instant updatedAt,
                                boolean library, UUID sourceId) {}

    public record TacticView(UUID id, UUID teamId, String sportCode, String name, TacticSystem.Category category, String family,
                             TacticSystem.CourtMode courtMode, String objective, String usageNotes, String advantages,
                             String disadvantages, String vigilance, UUID sourceId, boolean library, boolean editable,
                             int version, int totalDurationMs, Instant updatedAt, List<TacticScene.Step> steps) {}

    public record TacticRequest(
            @NotBlank @Size(max = 120) String name,
            @NotNull TacticSystem.Category category,
            @Size(max = 60) String family,
            @NotNull TacticSystem.CourtMode courtMode,
            @Size(max = 1000) String objective,
            @Size(max = 1000) String usageNotes,
            @Size(max = 2000) String advantages,
            @Size(max = 2000) String disadvantages,
            @Size(max = 2000) String vigilance,
            /* Obligatoire en modification : version lue (verrouillage optimiste). */
            Integer version,
            @NotEmpty @Size(max = TacticScene.MAX_STEPS) List<TacticScene.@Valid @NotNull Step> steps) {

        TacticSystem.Sheet sheet() {
            return new TacticSystem.Sheet(name, category, blank(family), courtMode, blank(objective), blank(usageNotes),
                    blank(advantages), blank(disadvantages), blank(vigilance));
        }

        private static String blank(String s) { return s == null || s.isBlank() ? null : s.trim(); }
    }

    public record DuplicateRequest(UUID teamId, @Size(max = 120) String name) {}

    private final TacticSystemRepository systems;
    private final TeamRepository teams;
    private final TacticService service;
    private final TeamAccess access;
    private final TacticUsageRepository usages;

    public TacticController(TacticSystemRepository systems, TeamRepository teams, TacticService service, TeamAccess access,
                            TacticUsageRepository usages) {
        this.systems = systems;
        this.teams = teams;
        this.service = service;
        this.access = access;
        this.usages = usages;
    }

    @GetMapping("/api/v1/teams/{teamId}/tactics")
    @Transactional(readOnly = true)
    public List<TacticSummary> list(@PathVariable UUID teamId) {
        access.require(CurrentUser.get(), teamId, Permission.TEAM_READ);
        return systems.findForTeam(teamId).stream().map(TacticController::summary).toList();
    }

    @GetMapping("/api/v1/tactics/{id}")
    @Transactional(readOnly = true)
    public TacticView one(@PathVariable UUID id) {
        CurrentUser me = CurrentUser.get();
        TacticSystem s = find(id);
        boolean editable = false;
        if (!s.isLibrary()) {
            TeamAccess.Access a = access.require(me, s.getTeamId(), Permission.TEAM_READ);
            editable = a.allows(Permission.TACTICS_WRITE);
        }
        return view(s, editable);
    }

    @PostMapping("/api/v1/teams/{teamId}/tactics")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public TacticView create(@PathVariable UUID teamId, @Valid @RequestBody TacticRequest body) {
        CurrentUser me = CurrentUser.get();
        access.require(me, teamId, Permission.TACTICS_WRITE);
        TacticSystem s = service.create(team(teamId), body.sheet(), body.steps(), me.id());
        return view(s, true);
    }

    @PutMapping("/api/v1/tactics/{id}")
    @Transactional
    public TacticView update(@PathVariable UUID id, @Valid @RequestBody TacticRequest body) {
        CurrentUser me = CurrentUser.get();
        TacticSystem s = writable(me, id);
        if (body.version() == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "version : obligatoire en modification");
        }
        service.update(s, body.version(), body.sheet(), body.steps(), me.id());
        systems.flush();
        return view(s, true);
    }

    @DeleteMapping("/api/v1/tactics/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void delete(@PathVariable UUID id) {
        CurrentUser me = CurrentUser.get();
        service.delete(writable(me, id), me.id());
    }

    /** Duplique dans l'équipe indiquée (par défaut celle du système) : base de la personnalisation (F-SYS-04). */
    @PostMapping("/api/v1/tactics/{id}/duplicate")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public TacticView duplicate(@PathVariable UUID id, @Valid @RequestBody(required = false) DuplicateRequest body) {
        CurrentUser me = CurrentUser.get();
        TacticSystem source = find(id);
        UUID target = body != null && body.teamId() != null ? body.teamId() : source.getTeamId();
        if (target == null) throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "teamId : équipe de destination obligatoire");
        if (!source.isLibrary()) access.require(me, source.getTeamId(), Permission.TEAM_READ);
        access.require(me, target, Permission.TACTICS_WRITE);
        Team team = team(target);
        if (!team.getSportProfile().getCode().equals(source.getSportCode())) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "SPORT_MISMATCH", "Ce système appartient à un autre sport");
        }
        TacticSystem copy = service.duplicate(source, team, body == null ? null : body.name(), me.id());
        if (source.isLibrary()) usages.save(new TacticUsage(me.id(), source.getId(), target, TacticUsage.Action.DUPLICATE, java.time.Instant.now()));
        return view(copy, true);
    }

    // ------------------------------------------------------------------

    private TacticSystem find(UUID id) {
        return systems.findById(id).filter(s -> !s.isDeleted()).orElseThrow(() -> ApiException.notFound("TACTIC_NOT_FOUND"));
    }

    private TacticSystem writable(CurrentUser me, UUID id) {
        TacticSystem s = find(id);
        if (s.isLibrary()) {
            access.denied(me, "tactic=" + id + " library");
        }
        access.require(me, s.getTeamId(), Permission.TACTICS_WRITE);
        return s;
    }

    private Team team(UUID teamId) {
        return teams.findById(teamId).filter(t -> !t.isDeleted()).orElseThrow(() -> ApiException.notFound("TEAM_NOT_FOUND"));
    }

    static TacticSummary summary(TacticSystem s) {
        return new TacticSummary(s.getId(), s.getTeamId(), s.getName(), s.getCategory(), s.getFamily(), s.getCourtMode(),
                s.getSteps().size(), TacticService.totalDurationMs(s), s.getUpdatedAt(), s.isLibrary(), s.getSourceId());
    }

    private TacticView view(TacticSystem s, boolean editable) {
        return new TacticView(s.getId(), s.getTeamId(), s.getSportCode(), s.getName(), s.getCategory(), s.getFamily(), s.getCourtMode(),
                s.getObjective(), s.getUsageNotes(), s.getAdvantages(), s.getDisadvantages(), s.getVigilance(), s.getSourceId(),
                s.isLibrary(), editable, s.getVersion(), TacticService.totalDurationMs(s), s.getUpdatedAt(), service.steps(s));
    }
}
