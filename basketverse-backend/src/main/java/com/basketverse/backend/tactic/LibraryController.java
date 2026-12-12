package com.basketverse.backend.tactic;

import com.basketverse.backend.common.ApiException;
import com.basketverse.backend.common.CurrentUser;
import com.basketverse.backend.team.Permission;
import com.basketverse.backend.team.Team;
import com.basketverse.backend.team.TeamAccess;
import com.basketverse.backend.team.TeamRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.text.Normalizer;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Bibliothèque des systèmes de jeu (F-SYS-01 à 05) : systèmes livrés pré-animés du sport de l'équipe,
 * recherche, filtres, favoris et historique d'utilisation propres à chaque utilisateur.
 * La personnalisation passe par la duplication dans l'équipe (POST /tactics/{id}/duplicate).
 */
@RestController
public class LibraryController {

    public record LibraryItem(UUID id, String name, TacticSystem.Category category, String family, TacticSystem.CourtMode courtMode,
                              String objective, int stepCount, int totalDurationMs, boolean favorite, int useCount,
                              Instant lastUsedAt, int copies) {}

    public record HistoryItem(UUID systemId, String name, TacticSystem.Category category, String family, TacticUsage.Action action,
                              Instant usedAt) {}

    public record ViewRequest(@NotNull UUID teamId) {}

    private final TacticSystemRepository systems;
    private final TacticFavoriteRepository favorites;
    private final TacticUsageRepository usages;
    private final TeamRepository teams;
    private final TeamAccess access;

    public LibraryController(TacticSystemRepository systems, TacticFavoriteRepository favorites, TacticUsageRepository usages,
                             TeamRepository teams, TeamAccess access) {
        this.systems = systems;
        this.favorites = favorites;
        this.usages = usages;
        this.teams = teams;
        this.access = access;
    }

    /**
     * Systèmes livrés pour le sport de l'équipe. Recherche sans accents ni casse dans le nom, la famille
     * et l'objectif ; filtres par catégorie, famille et favoris ; tri par nom, popularité ou utilisation récente.
     */
    @GetMapping("/api/v1/teams/{teamId}/library")
    @Transactional(readOnly = true)
    public List<LibraryItem> list(@PathVariable UUID teamId, @RequestParam(required = false) String q,
                                  @RequestParam(required = false) TacticSystem.Category category, @RequestParam(required = false) String family,
                                  @RequestParam(defaultValue = "false") boolean favoritesOnly, @RequestParam(defaultValue = "name") String sort) {
        CurrentUser me = CurrentUser.get();
        access.require(me, teamId, Permission.TEAM_READ);
        Team team = team(teamId);
        Set<UUID> favs = new HashSet<>(favorites.systemIdsOf(me.id()));
        Map<UUID, Integer> count = new HashMap<>();
        Map<UUID, Instant> last = new HashMap<>();
        for (TacticUsage u : usages.historyOf(me.id())) {
            count.merge(u.getSystemId(), 1, Integer::sum);
            last.putIfAbsent(u.getSystemId(), u.getUsedAt());
        }
        Map<UUID, Integer> copies = new HashMap<>();
        for (TacticSystem s : systems.findForTeam(teamId)) if (s.getSourceId() != null) copies.merge(s.getSourceId(), 1, Integer::sum);
        String needle = q == null || q.isBlank() ? null : fold(q);
        List<LibraryItem> out = new ArrayList<>();
        for (TacticSystem s : systems.findLibrary(team.getSportProfile().getCode())) {
            if (category != null && s.getCategory() != category) continue;
            if (family != null && !family.isBlank() && !family.equalsIgnoreCase(s.getFamily())) continue;
            if (favoritesOnly && !favs.contains(s.getId())) continue;
            if (needle != null && !fold(s.getName() + " " + s.getFamily() + " " + s.getObjective()).contains(needle)) continue;
            out.add(new LibraryItem(s.getId(), s.getName(), s.getCategory(), s.getFamily(), s.getCourtMode(), s.getObjective(),
                    s.getSteps().size(), TacticService.totalDurationMs(s), favs.contains(s.getId()), count.getOrDefault(s.getId(), 0),
                    last.get(s.getId()), copies.getOrDefault(s.getId(), 0)));
        }
        switch (sort) {
            case "popular" -> out.sort((a, b) -> b.useCount() != a.useCount() ? b.useCount() - a.useCount() : a.name().compareTo(b.name()));
            case "recent" -> out.sort((a, b) -> {
                if (a.lastUsedAt() == null && b.lastUsedAt() == null) return a.name().compareTo(b.name());
                if (a.lastUsedAt() == null) return 1;
                if (b.lastUsedAt() == null) return -1;
                return b.lastUsedAt().compareTo(a.lastUsedAt());
            });
            case "name" -> out.sort((a, b) -> a.category() != b.category() ? a.category().compareTo(b.category()) : a.name().compareTo(b.name()));
            default -> throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "sort : name, popular ou recent");
        }
        return out;
    }

    @PutMapping("/api/v1/library/{id}/favorite")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void favorite(@PathVariable UUID id) {
        CurrentUser me = CurrentUser.get();
        library(id);
        TacticFavorite.Key key = new TacticFavorite.Key(me.id(), id);
        if (!favorites.existsById(key)) favorites.save(new TacticFavorite(me.id(), id, Instant.now()));
    }

    @DeleteMapping("/api/v1/library/{id}/favorite")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void unfavorite(@PathVariable UUID id) {
        favorites.deleteById(new TacticFavorite.Key(CurrentUser.get().id(), id));
    }

    /** Consultation d'un système (ouverture de sa fiche animée) : alimente l'historique. */
    @PostMapping("/api/v1/library/{id}/views")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void viewed(@PathVariable UUID id, @Valid @RequestBody ViewRequest body) {
        CurrentUser me = CurrentUser.get();
        access.require(me, body.teamId(), Permission.TEAM_READ);
        library(id);
        usages.save(new TacticUsage(me.id(), id, body.teamId(), TacticUsage.Action.VIEW, Instant.now()));
    }

    /** Derniers systèmes utilisés par l'utilisateur (une ligne par système, la plus récente). */
    @GetMapping("/api/v1/library/history")
    @Transactional(readOnly = true)
    public List<HistoryItem> history(@RequestParam(defaultValue = "10") int limit) {
        CurrentUser me = CurrentUser.get();
        Map<UUID, TacticUsage> latest = new LinkedHashMap<>();
        for (TacticUsage u : usages.historyOf(me.id())) latest.putIfAbsent(u.getSystemId(), u);
        return latest.values().stream().limit(Math.max(1, Math.min(50, limit))).map(u -> {
            TacticSystem s = systems.findById(u.getSystemId()).orElseThrow();
            return new HistoryItem(s.getId(), s.getName(), s.getCategory(), s.getFamily(), u.getAction(), u.getUsedAt());
        }).toList();
    }

    private TacticSystem library(UUID id) {
        return systems.findById(id).filter(s -> !s.isDeleted() && s.isLibrary()).orElseThrow(() -> ApiException.notFound("TACTIC_NOT_FOUND"));
    }

    private Team team(UUID id) {
        return teams.findById(id).filter(t -> !t.isDeleted()).orElseThrow(() -> ApiException.notFound("TEAM_NOT_FOUND"));
    }

    static String fold(String s) {
        return Normalizer.normalize(s == null ? "" : s, Normalizer.Form.NFD).replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT);
    }
}
