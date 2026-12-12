package com.basketverse.backend.video;

import com.basketverse.backend.common.ApiException;
import com.basketverse.backend.common.CurrentUser;
import com.basketverse.backend.storage.FileStorage;
import com.basketverse.backend.team.Permission;
import com.basketverse.backend.team.Team;
import com.basketverse.backend.team.TeamAccess;
import com.basketverse.backend.team.TeamRepository;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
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

import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Module vidéo (F-VID-01 à 08) : bibliothèque de l'équipe, lecture par plages, annotations.
 * Lecture : tout membre (TEAM_READ). Import et annotation : MEDIA_WRITE (encadrement).
 */
@RestController
public class VideoController {

    public static final String COLOR = "^#[0-9a-fA-F]{6}$";

    public record VideoView(UUID id, UUID teamId, String title, String originalName, String contentType, long sizeBytes,
                            Long durationMs, Integer width, Integer height, Double fps, Instant createdAt, int annotationCount,
                            boolean editable) {}

    public record StreamUrl(String url, Instant expiresAt) {}

    public record Usage(long usedBytes, long quotaBytes, long maxFileBytes) {}

    public record RenameRequest(@NotBlank @Size(max = 160) String title) {}

    public record KeyframeDto(@NotNull @DecimalMin("0") @DecimalMax("1") Double x, @NotNull @DecimalMin("0") @DecimalMax("1") Double y,
                              @NotNull @DecimalMin("0") @DecimalMax("86400") Double t) {}

    public record OverlayDto(
            @NotNull @Pattern(regexp = "point|curve") String type,
            @NotNull @Pattern(regexp = COLOR) String color,
            @DecimalMin("1") @DecimalMax("64") Double size,
            @Size(max = 40) String label,
            @Pattern(regexp = "solid|dashed|arrow") String style,
            @Pattern(regexp = "movement|pass|dribble|run") String kind,
            @Pattern(regexp = "progressive|full") String reveal,
            @NotNull @Size(min = 1, max = 2000) List<@Valid @NotNull KeyframeDto> keyframes) {}

    public record MarkerDto(@NotNull @DecimalMin("0") @DecimalMax("86400") Double t, @NotBlank @Size(max = 60) String label,
                            @Pattern(regexp = COLOR) String color) {}

    public record AnnotationRequest(
            @NotBlank @Size(max = 120) String title,
            @Pattern(regexp = "smooth|linear") String interpolation,
            Integer version,
            @NotNull @Size(max = 200) List<@Valid @NotNull OverlayDto> overlays,
            @NotNull @Size(max = 200) List<@Valid @NotNull MarkerDto> markers,
            UUID commentaryMediaId,
            @DecimalMin("-3600") @DecimalMax("3600") Double commentaryOffset,
            @Size(max = 300) List<@Valid @NotNull CaptionDto> captions) {

        VideoService.AnnotationInput toInput() {
            return new VideoService.AnnotationInput(title, interpolation,
                    overlays.stream().map(o -> new VideoService.OverlayInput(o.type(), o.color(), o.size(), o.label(), o.style(), o.kind(),
                            o.reveal(), o.keyframes().stream().map(k -> new VideoService.Keyframe(k.x(), k.y(), k.t())).toList())).toList(),
                    markers.stream().map(m -> new VideoService.Marker(m.t(), m.label().trim(), m.color())).toList(),
                    commentaryMediaId, commentaryOffset == null ? 0 : commentaryOffset,
                    captions == null ? List.of() : captions.stream().map(c -> new VideoService.Caption(c.start(), c.end(), c.text().trim())).toList());
        }
    }

    /** Sous-titre pédagogique (F-VID-09). */
    public record CaptionDto(@NotNull @DecimalMin("0") @DecimalMax("86400") Double start, @NotNull @DecimalMin("0") @DecimalMax("86400") Double end,
                             @NotBlank @Size(max = 200) String text) {}

    /** Média de l'équipe (son, image) pour les parcours et les pistes de commentaire. */
    public record MediaView(UUID id, String kind, String title, String contentType, long sizeBytes, Long durationMs, Instant createdAt) {}

    public record OverlayView(UUID id, String type, String color, double size, String label, String style, String kind, String reveal,
                              List<VideoService.Keyframe> keyframes) {}

    public record AnnotationView(UUID id, UUID mediaId, UUID authorId, String title, String interpolation, int version,
                                 Instant updatedAt, boolean editable, List<OverlayView> overlays, List<VideoService.Marker> markers,
                                 UUID commentaryMediaId, double commentaryOffset, List<VideoService.Caption> captions) {}

    private final MediaRepository media;
    private final VideoAnnotationRepository annotations;
    private final TeamRepository teams;
    private final VideoService service;
    private final FileStorage storage;
    private final StreamTokens tokens;
    private final TeamAccess access;

    public VideoController(MediaRepository media, VideoAnnotationRepository annotations, TeamRepository teams, VideoService service,
                           FileStorage storage, StreamTokens tokens, TeamAccess access) {
        this.media = media;
        this.annotations = annotations;
        this.teams = teams;
        this.service = service;
        this.storage = storage;
        this.tokens = tokens;
        this.access = access;
    }

    // ------------------------------------------------------------------ Bibliothèque

    @GetMapping("/api/v1/teams/{teamId}/videos")
    @Transactional(readOnly = true)
    public List<VideoView> list(@PathVariable UUID teamId) {
        TeamAccess.Access a = access.require(CurrentUser.get(), teamId, Permission.TEAM_READ);
        Map<UUID, Integer> counts = new HashMap<>();
        for (Object[] row : annotations.countByMediaForTeam(teamId)) counts.put((UUID) row[0], ((Number) row[1]).intValue());
        boolean editable = a.allows(Permission.MEDIA_WRITE);
        return media.findForTeam(teamId, Media.Kind.VIDEO).stream().map(m -> view(m, counts.getOrDefault(m.getId(), 0), editable)).toList();
    }

    @GetMapping("/api/v1/teams/{teamId}/videos/usage")
    @Transactional(readOnly = true)
    public Usage usage(@PathVariable UUID teamId) {
        access.require(CurrentUser.get(), teamId, Permission.MEDIA_WRITE);
        return new Usage(media.usedBytes(teamId), service.teamQuotaBytes(), service.maxBytes());
    }

    /**
     * Import (F-VID-01) : corps brut de la vidéo, reçu en flux. Le type est reconnu par la signature du fichier ;
     * durée et dimensions sont mesurées par le client avant l'envoi.
     */
    @PostMapping("/api/v1/teams/{teamId}/videos")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public VideoView upload(@PathVariable UUID teamId, @RequestParam String title, @RequestParam(defaultValue = "false") boolean consent,
                            @RequestParam(required = false) String fileName, @RequestParam(required = false) Long durationMs,
                            @RequestParam(required = false) Integer width, @RequestParam(required = false) Integer height,
                            @RequestParam(required = false) Double fps, HttpServletRequest request) throws IOException {
        CurrentUser me = CurrentUser.get();
        access.require(me, teamId, Permission.MEDIA_WRITE);
        String t = title.trim();
        if (t.isEmpty() || t.length() > 160) throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "title : 1 à 160 caractères");
        if (fileName != null && fileName.length() > 255) fileName = fileName.substring(0, 255);
        Media.Probe probe = new Media.Probe(
                bounded(durationMs, 1, 24L * 3600 * 1000), width == null ? null : (int) (long) bounded((long) width, 16, 8192),
                height == null ? null : (int) (long) bounded((long) height, 16, 8192), fps == null || fps <= 0 || fps > 240 ? null : fps);
        Team team = teams.findById(teamId).filter(x -> !x.isDeleted()).orElseThrow(() -> ApiException.notFound("TEAM_NOT_FOUND"));
        Media m = service.upload(team, t, fileName, consent, probe, request.getContentLengthLong(), request.getInputStream(), me.id());
        return view(m, 0, true);
    }

    @GetMapping("/api/v1/videos/{id}")
    @Transactional(readOnly = true)
    public VideoView one(@PathVariable UUID id) {
        CurrentUser me = CurrentUser.get();
        Media m = find(id);
        TeamAccess.Access a = access.require(me, m.getTeamId(), Permission.TEAM_READ);
        return view(m, annotations.findForMedia(id).size(), a.allows(Permission.MEDIA_WRITE));
    }

    @PutMapping("/api/v1/videos/{id}")
    @Transactional
    public VideoView rename(@PathVariable UUID id, @Valid @RequestBody RenameRequest body) {
        Media m = writable(id);
        m.rename(body.title().trim());
        return view(m, annotations.findForMedia(id).size(), true);
    }

    @DeleteMapping("/api/v1/videos/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void delete(@PathVariable UUID id) {
        service.delete(writable(id), CurrentUser.get().id());
    }

    // ------------------------------------------------------------------ Sons et images (parcours, commentaires)

    @GetMapping("/api/v1/teams/{teamId}/media")
    @Transactional(readOnly = true)
    public List<MediaView> listMedia(@PathVariable UUID teamId, @RequestParam Media.Kind kind) {
        access.require(CurrentUser.get(), teamId, Permission.TEAM_READ);
        return media.findForTeam(teamId, kind).stream().map(VideoController::mediaView).toList();
    }

    /** Import d'un son ou d'une image (corps brut, type reconnu par la signature). Les vidéos passent par /videos. */
    @PostMapping("/api/v1/teams/{teamId}/media")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public MediaView uploadMedia(@PathVariable UUID teamId, @RequestParam Media.Kind kind, @RequestParam String title,
                                 @RequestParam(defaultValue = "false") boolean consent, @RequestParam(required = false) String fileName,
                                 @RequestParam(required = false) Long durationMs, HttpServletRequest request) throws IOException {
        CurrentUser me = CurrentUser.get();
        access.require(me, teamId, Permission.MEDIA_WRITE);
        if (kind != Media.Kind.AUDIO && kind != Media.Kind.IMAGE) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "kind : AUDIO ou IMAGE (les vidéos passent par /videos)");
        }
        String t = title.trim();
        if (t.isEmpty() || t.length() > 160) throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "title : 1 à 160 caractères");
        Team team = teams.findById(teamId).filter(x -> !x.isDeleted()).orElseThrow(() -> ApiException.notFound("TEAM_NOT_FOUND"));
        Media m = service.upload(team, kind, t, fileName == null ? null : fileName.substring(0, Math.min(255, fileName.length())), consent,
                new Media.Probe(bounded(durationMs, 1, 24L * 3600 * 1000), null, null, null), request.getContentLengthLong(),
                request.getInputStream(), me.id());
        return mediaView(m);
    }

    static MediaView mediaView(Media m) {
        return new MediaView(m.getId(), m.getKind().name(), m.getTitle(), m.getContentType(), m.getSizeBytes(), m.getDurationMs(), m.getCreatedAt());
    }

    // ------------------------------------------------------------------ Lecture par plages

    /** Adresse de lecture signée : l'élément vidéo du navigateur ne transmet pas le jeton d'accès. */
    @GetMapping("/api/v1/videos/{id}/stream-url")
    @Transactional(readOnly = true)
    public StreamUrl streamUrl(@PathVariable UUID id) {
        CurrentUser me = CurrentUser.get();
        Media m = find(id);
        access.require(me, m.getTeamId(), Permission.TEAM_READ);
        String token = tokens.issue(id, me.id(), me.admin());
        return new StreamUrl("/api/v1/videos/" + id + "/stream?st=" + token, tokens.expiry(token));
    }

    /** Lecture et déplacement dans la vidéo par requêtes partielles (Range → 206), sans charger le fichier en mémoire. */
    @GetMapping("/api/v1/videos/{id}/stream")
    @Transactional(readOnly = true)
    public ResponseEntity<Resource> stream(@PathVariable UUID id, @RequestParam("st") String token) {
        StreamTokens.Claims c = tokens.verify(token).filter(x -> x.mediaId().equals(id))
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "INVALID_STREAM_TOKEN", "Adresse de lecture expirée ou invalide"));
        Media m = find(id);
        access.require(new CurrentUser(c.userId(), c.admin()), m.getTeamId(), Permission.TEAM_READ);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(m.getContentType()))
                .header("Accept-Ranges", "bytes")
                .header("X-Content-Type-Options", "nosniff")
                .cacheControl(CacheControl.maxAge(Duration.ofHours(1)).cachePrivate())
                .body(new FileSystemResource(storage.file(m.getStoredPath())));
    }

    // ------------------------------------------------------------------ Annotations (F-VID-03 à 08)

    @GetMapping("/api/v1/videos/{id}/annotations")
    @Transactional(readOnly = true)
    public List<AnnotationView> annotations(@PathVariable UUID id) {
        CurrentUser me = CurrentUser.get();
        Media m = find(id);
        boolean editable = access.require(me, m.getTeamId(), Permission.TEAM_READ).allows(Permission.MEDIA_WRITE);
        return annotations.findForMedia(id).stream().map(a -> view(a, editable)).toList();
    }

    @PostMapping("/api/v1/videos/{id}/annotations")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public AnnotationView createAnnotation(@PathVariable UUID id, @Valid @RequestBody AnnotationRequest body) {
        CurrentUser me = CurrentUser.get();
        Media m = writable(id);
        VideoAnnotation a = new VideoAnnotation(m, me.id(), service.now());
        service.saveAnnotation(a, body.toInput(), me.id());
        annotations.save(a);
        return view(a, true);
    }

    @PutMapping("/api/v1/annotations/{id}")
    @Transactional
    public AnnotationView updateAnnotation(@PathVariable UUID id, @Valid @RequestBody AnnotationRequest body) {
        CurrentUser me = CurrentUser.get();
        VideoAnnotation a = annotation(id);
        writable(a.getMedia().getId());
        if (body.version() == null) throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "version : obligatoire en modification");
        if (body.version() != a.getVersion()) {
            throw new ApiException(HttpStatus.CONFLICT, "STALE_VERSION", "Cette annotation a été modifiée entre-temps. Rechargez-la avant d'enregistrer.");
        }
        service.saveAnnotation(a, body.toInput(), me.id());
        annotations.flush();
        return view(a, true);
    }

    @DeleteMapping("/api/v1/annotations/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void deleteAnnotation(@PathVariable UUID id) {
        VideoAnnotation a = annotation(id);
        writable(a.getMedia().getId());
        a.delete(service.now());
    }

    // ------------------------------------------------------------------

    private Media find(UUID id) {
        return media.findById(id).filter(m -> !m.isDeleted()).orElseThrow(() -> ApiException.notFound("VIDEO_NOT_FOUND"));
    }

    private VideoAnnotation annotation(UUID id) {
        return annotations.findById(id).filter(a -> !a.isDeleted() && !a.getMedia().isDeleted())
                .orElseThrow(() -> ApiException.notFound("ANNOTATION_NOT_FOUND"));
    }

    private Media writable(UUID id) {
        Media m = find(id);
        access.require(CurrentUser.get(), m.getTeamId(), Permission.MEDIA_WRITE);
        return m;
    }

    private static Long bounded(Long v, long min, long max) {
        return v == null || v < min || v > max ? null : v;
    }

    private static VideoView view(Media m, int annotationCount, boolean editable) {
        return new VideoView(m.getId(), m.getTeamId(), m.getTitle(), m.getOriginalName(), m.getContentType(), m.getSizeBytes(),
                m.getDurationMs(), m.getWidth(), m.getHeight(), m.getFps(), m.getCreatedAt(), annotationCount, editable);
    }

    private AnnotationView view(VideoAnnotation a, boolean editable) {
        return new AnnotationView(a.getId(), a.getMedia().getId(), a.getAuthorId(), a.getTitle(), a.getInterpolation(), a.getVersion(),
                a.getUpdatedAt(), editable,
                a.getOverlays().stream().map(o -> {
                    AnnotationOverlay.Content c = o.content();
                    return new OverlayView(o.getId(), c.type(), c.color(), c.size(), c.label(), c.style(), c.kind(), c.reveal(),
                            service.keyframes(c.keyframesJson()));
                }).toList(),
                service.markers(a.getMarkers()), a.getCommentaryMediaId(), a.getCommentaryOffset(), service.captions(a.getCaptions()));
    }
}
