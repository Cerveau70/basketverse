package com.basketverse.backend.learning;

import com.basketverse.backend.common.ApiException;
import com.basketverse.backend.common.CurrentUser;
import com.basketverse.backend.player.PlayerRepository;
import com.basketverse.backend.team.Permission;
import com.basketverse.backend.team.Team;
import com.basketverse.backend.team.TeamAccess;
import com.basketverse.backend.team.TeamRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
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
import tools.jackson.databind.JsonNode;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Parcours d'auto-entraînement multimédia (F-GEN-03, 06, 07) et contenus réutilisables.
 * Écriture : SESSIONS_WRITE ; lecture : membres de l'équipe ; un joueur ne voit que les parcours publiés et sa progression.
 */
@RestController
public class LearningController {

    // ------------------------------------------------------------------ Contrats

    public record ContentRequest(Content.Kind kind, @NotBlank @Size(max = 120) String title, @NotNull JsonNode body) {}

    public record ContentSummary(UUID id, Content.Kind kind, String title, int currentVersion, Instant updatedAt, boolean used) {}

    public record VersionRef(int version, Instant createdAt) {}

    public record ContentView(UUID id, Content.Kind kind, String title, int currentVersion, Instant updatedAt, JsonNode body,
                              List<VersionRef> versions, boolean used) {}

    public record StepDto(UUID stepId, @NotNull UUID contentId, @Min(1) Integer pinnedVersion, @Size(max = 120) String title,
                          @Min(0) @Max(7200) Integer minSeconds) {}

    public record PathRequest(@NotBlank @Size(max = 120) String title, @Size(max = 2000) String description, @Size(max = 1000) String objective,
                              boolean published, Integer version, @NotNull @Size(max = 50) List<@Valid @NotNull StepDto> steps) {}

    public record StepProgress(String status, int secondsSpent, Integer quizScore, Integer quizTotal, int attempts, Instant completedAt) {}

    public record PathSummary(UUID id, String title, String description, String objective, boolean published, int stepCount,
                              Instant updatedAt, Integer stepsDone, int playersStarted) {}

    public record StepView(UUID id, UUID contentId, Content.Kind kind, String contentTitle, String title, Integer pinnedVersion,
                           int effectiveVersion, int latestVersion, int minSeconds) {}

    public record PathView(UUID id, String title, String description, String objective, boolean published, int version, boolean editable,
                           List<StepView> steps) {}

    public record PlayStep(UUID id, Content.Kind kind, String title, int minSeconds, int version, JsonNode body, StepProgress progress) {}

    public record PlayView(UUID id, String title, String description, String objective, int stepsDone, int total, int secondsSpent,
                           boolean asPlayer, List<PlayStep> steps) {}

    public record TimeRequest(@NotNull @Min(1) @Max(3600) Integer seconds) {}

    public record QuizRequest(@NotNull @Size(max = 30) List<Integer> answers) {}

    public record PlayerProgress(UUID playerId, String playerName, int stepsDone, int total, int secondsSpent, Integer quizPercent,
                                 Instant lastActivity, boolean completed) {}

    // ------------------------------------------------------------------

    private final ContentRepository contents;
    private final LearningPathRepository paths;
    private final PathProgressRepository progress;
    private final PlayerRepository players;
    private final TeamRepository teams;
    private final LearningService service;
    private final TeamAccess access;

    public LearningController(ContentRepository contents, LearningPathRepository paths, PathProgressRepository progress,
                              PlayerRepository players, TeamRepository teams, LearningService service, TeamAccess access) {
        this.contents = contents;
        this.paths = paths;
        this.progress = progress;
        this.players = players;
        this.teams = teams;
        this.service = service;
        this.access = access;
    }

    // ------------------------------------------------------------------ Contenus

    @GetMapping("/api/v1/teams/{teamId}/contents")
    @Transactional(readOnly = true)
    public List<ContentSummary> listContents(@PathVariable UUID teamId) {
        access.require(CurrentUser.get(), teamId, Permission.ROSTER_READ);
        return contents.findForTeam(teamId).stream()
                .map(c -> new ContentSummary(c.getId(), c.getKind(), c.getTitle(), c.getCurrentVersion(), c.getUpdatedAt(), contents.used(c.getId()))).toList();
    }

    @PostMapping("/api/v1/teams/{teamId}/contents")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public ContentView createContent(@PathVariable UUID teamId, @Valid @RequestBody ContentRequest body) {
        CurrentUser me = CurrentUser.get();
        access.require(me, teamId, Permission.SESSIONS_WRITE);
        if (body.kind() == null) throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "kind : obligatoire");
        return view(service.createContent(team(teamId), body.kind(), body.title().trim(), body.body(), me.id()));
    }

    @GetMapping("/api/v1/contents/{id}")
    @Transactional(readOnly = true)
    public ContentView content(@PathVariable UUID id) {
        Content c = findContent(id);
        access.require(CurrentUser.get(), c.getTeamId(), Permission.ROSTER_READ);
        return view(c);
    }

    @GetMapping("/api/v1/contents/{id}/versions/{version}")
    @Transactional(readOnly = true)
    public JsonNode contentVersion(@PathVariable UUID id, @PathVariable int version) {
        Content c = findContent(id);
        access.require(CurrentUser.get(), c.getTeamId(), Permission.ROSTER_READ);
        return service.forPlayer(Content.Kind.TEXT, service.body(c, version));
    }

    @PutMapping("/api/v1/contents/{id}")
    @Transactional
    public ContentView updateContent(@PathVariable UUID id, @Valid @RequestBody ContentRequest body) {
        CurrentUser me = CurrentUser.get();
        Content c = findContent(id);
        access.require(me, c.getTeamId(), Permission.SESSIONS_WRITE);
        service.updateContent(c, body.title().trim(), body.body(), me.id());
        return view(c);
    }

    @DeleteMapping("/api/v1/contents/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void deleteContent(@PathVariable UUID id) {
        Content c = findContent(id);
        access.require(CurrentUser.get(), c.getTeamId(), Permission.SESSIONS_WRITE);
        if (contents.used(id)) throw new ApiException(HttpStatus.CONFLICT, "CONTENT_IN_USE", "Ce contenu est utilisé dans un parcours");
        c.delete(service.now());
    }

    // ------------------------------------------------------------------ Parcours

    @GetMapping("/api/v1/teams/{teamId}/paths")
    @Transactional(readOnly = true)
    public List<PathSummary> listPaths(@PathVariable UUID teamId) {
        TeamAccess.Access a = access.require(CurrentUser.get(), teamId, Permission.TEAM_READ);
        boolean staff = a.allows(Permission.ROSTER_READ);
        UUID me = a.ownPlayerId();
        return paths.findForTeam(teamId).stream().filter(p -> staff || p.isPublished()).map(p -> {
            List<PathProgress> all = progress.findByPathId(p.getId());
            Integer done = me == null ? null : (int) all.stream().filter(x -> me.equals(x.getPlayerId()) && x.getStatus() == PathProgress.Status.DONE
                    && stepExists(p, x.getStepId())).count();
            int started = (int) all.stream().map(PathProgress::getPlayerId).distinct().count();
            return new PathSummary(p.getId(), p.getTitle(), p.getDescription(), p.getObjective(), p.isPublished(), p.getSteps().size(),
                    p.getUpdatedAt(), done, staff ? started : 0);
        }).toList();
    }

    @PostMapping("/api/v1/teams/{teamId}/paths")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public PathView createPath(@PathVariable UUID teamId, @Valid @RequestBody PathRequest body) {
        CurrentUser me = CurrentUser.get();
        access.require(me, teamId, Permission.SESSIONS_WRITE);
        LearningPath p = new LearningPath(team(teamId), me.id(), service.now());
        p.apply(header(body), steps(teamId, body.steps(), p), service.now());
        p = paths.saveAndFlush(p);
        return view(p, true);
    }

    @GetMapping("/api/v1/paths/{id}")
    @Transactional(readOnly = true)
    public PathView path(@PathVariable UUID id) {
        LearningPath p = findPath(id);
        TeamAccess.Access a = access.require(CurrentUser.get(), p.getTeamId(), Permission.ROSTER_READ);
        return view(p, a.allows(Permission.SESSIONS_WRITE));
    }

    @PutMapping("/api/v1/paths/{id}")
    @Transactional
    public PathView updatePath(@PathVariable UUID id, @Valid @RequestBody PathRequest body) {
        LearningPath p = findPath(id);
        access.require(CurrentUser.get(), p.getTeamId(), Permission.SESSIONS_WRITE);
        if (body.version() == null || body.version() != p.getVersion()) {
            throw new ApiException(HttpStatus.CONFLICT, "STALE_VERSION", "Ce parcours a été modifié entre-temps. Rechargez-le avant d'enregistrer.");
        }
        p.apply(header(body), steps(p.getTeamId(), body.steps(), p), service.now());
        paths.flush();
        return view(p, true);
    }

    @DeleteMapping("/api/v1/paths/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void deletePath(@PathVariable UUID id) {
        LearningPath p = findPath(id);
        access.require(CurrentUser.get(), p.getTeamId(), Permission.SESSIONS_WRITE);
        p.delete(service.now());
    }

    // ------------------------------------------------------------------ Lecture d'un parcours et progression (F-GEN-07)

    @GetMapping("/api/v1/paths/{id}/play")
    @Transactional(readOnly = true)
    public PlayView play(@PathVariable UUID id) {
        LearningPath p = findPath(id);
        TeamAccess.Access a = access.require(CurrentUser.get(), p.getTeamId(), Permission.TEAM_READ);
        boolean staff = a.allows(Permission.ROSTER_READ);
        if (!staff && !p.isPublished()) throw ApiException.notFound("PATH_NOT_FOUND");
        UUID me = staff ? null : a.ownPlayerId();
        Map<UUID, PathProgress> mine = new HashMap<>();
        if (me != null) for (PathProgress x : progress.findByPathIdAndPlayerId(id, me)) mine.put(x.getStepId(), x);
        List<PlayStep> steps = new ArrayList<>();
        int done = 0;
        int seconds = 0;
        for (PathStep s : p.getSteps()) {
            PathProgress x = mine.get(s.getId());
            if (x != null && x.getStatus() == PathProgress.Status.DONE) done++;
            if (x != null) seconds += x.getSecondsSpent();
            String body = service.body(s.getContent(), s.effectiveVersion());
            steps.add(new PlayStep(s.getId(), s.getContent().getKind(), s.getTitle() != null ? s.getTitle() : s.getContent().getTitle(),
                    s.getMinSeconds(), s.effectiveVersion(), service.forPlayer(s.getContent().getKind(), body), progressView(x)));
        }
        return new PlayView(p.getId(), p.getTitle(), p.getDescription(), p.getObjective(), done, steps.size(), seconds, me != null, steps);
    }

    @PostMapping("/api/v1/paths/{id}/steps/{stepId}/time")
    @Transactional
    public StepProgress time(@PathVariable UUID id, @PathVariable UUID stepId, @Valid @RequestBody TimeRequest body) {
        Ctx c = playerContext(id, stepId);
        return progressView(service.addTime(c.path(), c.step(), c.playerId(), body.seconds()));
    }

    @PostMapping("/api/v1/paths/{id}/steps/{stepId}/complete")
    @Transactional
    public StepProgress complete(@PathVariable UUID id, @PathVariable UUID stepId) {
        Ctx c = playerContext(id, stepId);
        return progressView(service.complete(c.path(), c.step(), c.playerId()));
    }

    @PostMapping("/api/v1/paths/{id}/steps/{stepId}/quiz")
    @Transactional
    public LearningService.QuizResult quiz(@PathVariable UUID id, @PathVariable UUID stepId, @Valid @RequestBody QuizRequest body) {
        Ctx c = playerContext(id, stepId);
        return service.answerQuiz(c.path(), c.step(), c.playerId(), body.answers());
    }

    /** Suivi de l'encadrement : avancement de chaque joueur de l'équipe. */
    @GetMapping("/api/v1/paths/{id}/progress")
    @Transactional(readOnly = true)
    public List<PlayerProgress> pathProgress(@PathVariable UUID id) {
        LearningPath p = findPath(id);
        access.require(CurrentUser.get(), p.getTeamId(), Permission.ROSTER_READ);
        Map<UUID, List<PathProgress>> byPlayer = new LinkedHashMap<>();
        for (PathProgress x : progress.findByPathId(id)) {
            if (stepExists(p, x.getStepId())) byPlayer.computeIfAbsent(x.getPlayerId(), k -> new ArrayList<>()).add(x);
        }
        int total = p.getSteps().size();
        return byPlayer.entrySet().stream().map(e -> {
            List<PathProgress> l = e.getValue();
            int done = (int) l.stream().filter(x -> x.getStatus() == PathProgress.Status.DONE).count();
            int seconds = l.stream().mapToInt(PathProgress::getSecondsSpent).sum();
            int qs = l.stream().filter(x -> x.getQuizTotal() != null).mapToInt(PathProgress::getQuizScore).sum();
            int qt = l.stream().filter(x -> x.getQuizTotal() != null).mapToInt(PathProgress::getQuizTotal).sum();
            Instant last = l.stream().map(PathProgress::getUpdatedAt).max(Instant::compareTo).orElse(null);
            String name = players.findById(e.getKey()).map(pl -> pl.getFirstName() + " " + pl.getLastName()).orElse("?");
            return new PlayerProgress(e.getKey(), name, done, total, seconds, qt == 0 ? null : Math.round(qs * 100f / qt), last, done == total && total > 0);
        }).toList();
    }

    // ------------------------------------------------------------------ Outils

    private record Ctx(LearningPath path, PathStep step, UUID playerId) {}

    /** Seul le joueur concerné enregistre sa progression (l'encadrement prévisualise sans laisser de trace). */
    private Ctx playerContext(UUID pathId, UUID stepId) {
        CurrentUser me = CurrentUser.get();
        LearningPath p = findPath(pathId);
        TeamAccess.Access a = access.require(me, p.getTeamId(), Permission.TEAM_READ);
        if (a.ownPlayerId() == null || !p.isPublished()) access.denied(me, "path=" + pathId + " progress");
        PathStep s = p.getSteps().stream().filter(x -> x.getId().equals(stepId)).findFirst().orElseThrow(() -> ApiException.notFound("STEP_NOT_FOUND"));
        return new Ctx(p, s, a.ownPlayerId());
    }

    private static boolean stepExists(LearningPath p, UUID stepId) {
        return p.getSteps().stream().anyMatch(s -> s.getId().equals(stepId));
    }

    private LearningPath.Header header(PathRequest b) {
        return new LearningPath.Header(b.title().trim(), blank(b.description()), blank(b.objective()), b.published());
    }

    private List<PathStep.Content> steps(UUID teamId, List<StepDto> dtos, LearningPath path) {
        List<PathStep.Content> out = new ArrayList<>();
        for (StepDto d : dtos) {
            Content c = findContent(d.contentId());
            if (!c.getTeamId().equals(teamId)) LearningService.invalid("Contenu hors de l'équipe");
            if (d.pinnedVersion() != null && d.pinnedVersion() > c.getCurrentVersion()) LearningService.invalid("Version " + d.pinnedVersion() + " inexistante pour « " + c.getTitle() + " »");
            out.add(new PathStep.Content(d.stepId(), c, d.pinnedVersion(), blank(d.title()), d.minSeconds() == null ? 0 : d.minSeconds()));
        }
        return out;
    }

    private Team team(UUID id) {
        return teams.findById(id).filter(t -> !t.isDeleted()).orElseThrow(() -> ApiException.notFound("TEAM_NOT_FOUND"));
    }

    private Content findContent(UUID id) {
        return contents.findById(id).filter(c -> !c.isDeleted()).orElseThrow(() -> ApiException.notFound("CONTENT_NOT_FOUND"));
    }

    private LearningPath findPath(UUID id) {
        return paths.findById(id).filter(p -> !p.isDeleted()).orElseThrow(() -> ApiException.notFound("PATH_NOT_FOUND"));
    }

    private ContentView view(Content c) {
        return new ContentView(c.getId(), c.getKind(), c.getTitle(), c.getCurrentVersion(), c.getUpdatedAt(),
                service.forPlayer(Content.Kind.TEXT, service.body(c, c.getCurrentVersion())),
                contents.versions(c.getId()).stream().map(v -> new VersionRef(v.getVersion(), v.getCreatedAt())).toList(), contents.used(c.getId()));
    }

    private static PathView view(LearningPath p, boolean editable) {
        return new PathView(p.getId(), p.getTitle(), p.getDescription(), p.getObjective(), p.isPublished(), p.getVersion(), editable,
                p.getSteps().stream().map(s -> new StepView(s.getId(), s.getContent().getId(), s.getContent().getKind(), s.getContent().getTitle(),
                        s.getTitle(), s.getContentVersion(), s.effectiveVersion(), s.getContent().getCurrentVersion(), s.getMinSeconds())).toList());
    }

    private static StepProgress progressView(PathProgress x) {
        return x == null ? null : new StepProgress(x.getStatus().name(), x.getSecondsSpent(), x.getQuizScore(), x.getQuizTotal(), x.getAttempts(), x.getCompletedAt());
    }

    private static String blank(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
