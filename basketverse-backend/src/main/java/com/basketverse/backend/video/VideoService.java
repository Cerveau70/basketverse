package com.basketverse.backend.video;

import com.basketverse.backend.audit.AuditService;
import com.basketverse.backend.common.ApiException;
import com.basketverse.backend.storage.FileStorage;
import com.basketverse.backend.team.Team;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

import java.io.InputStream;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/** Règles du module vidéo : import contrôlé (taille, type, quota, consentement), annotations cohérentes. */
@Service
public class VideoService {

    public record Keyframe(double x, double y, double t) {}

    public record Marker(double t, String label, String color) {}

    public record OverlayInput(String type, String color, Double size, String label, String style, String kind, String reveal,
                               List<Keyframe> keyframes) {}

    /** Sous-titre pédagogique (F-VID-09) : texte affiché de start à end (secondes). */
    public record Caption(double start, double end, String text) {}

    public record AnnotationInput(String title, String interpolation, List<OverlayInput> overlays, List<Marker> markers,
                                  UUID commentaryMediaId, double commentaryOffset, List<Caption> captions) {}

    private static final TypeReference<List<Keyframe>> KEYFRAMES = new TypeReference<>() {};
    private static final TypeReference<List<Marker>> MARKERS = new TypeReference<>() {};
    private static final TypeReference<List<Caption>> CAPTIONS = new TypeReference<>() {};

    private final MediaRepository media;
    private final FileStorage storage;
    private final AuditService audit;
    private final ObjectMapper json;
    private final long maxBytes;
    private final long teamQuotaBytes;
    private final Clock clock = Clock.systemUTC();

    public VideoService(MediaRepository media, FileStorage storage, AuditService audit, ObjectMapper json,
                        @Value("${basketverse.video.max-bytes:8589934592}") long maxBytes,
                        @Value("${basketverse.video.team-quota-bytes:107374182400}") long teamQuotaBytes) {
        this.media = media;
        this.storage = storage;
        this.audit = audit;
        this.json = json;
        this.maxBytes = maxBytes;
        this.teamQuotaBytes = teamQuotaBytes;
    }

    public long maxBytes() { return maxBytes; }

    public long teamQuotaBytes() { return teamQuotaBytes; }

    public Instant now() { return Instant.now(clock); }

    /**
     * Import d'une vidéo (F-VID-01). {@code declaredLength} : Content-Length annoncé (-1 si inconnu), vérifié
     * avant de lire le flux ; la taille réelle est de toute façon bornée pendant l'écriture.
     */
    public Media upload(Team team, String title, String originalName, boolean consent, Media.Probe probe, long declaredLength,
                        InputStream body, UUID userId) {
        return upload(team, Media.Kind.VIDEO, title, originalName, consent, probe, declaredLength, body, userId);
    }

    /** Import d'un média (vidéo, son, image) : mêmes contrôles de taille, de quota et de consentement. */
    public Media upload(Team team, Media.Kind kind, String title, String originalName, boolean consent, Media.Probe probe, long declaredLength,
                        InputStream body, UUID userId) {
        if (!consent) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "CONSENT_REQUIRED",
                    "Confirmez que les joueurs filmés ont donné leur accord");
        }
        long used = media.usedBytes(team.getId());
        long room = Math.max(0, teamQuotaBytes - used);
        if (declaredLength > maxBytes) {
            throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "FILE_TOO_LARGE", "Vidéo trop volumineuse (" + gb(maxBytes) + " au plus)");
        }
        if (declaredLength > room) {
            throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "QUOTA_EXCEEDED",
                    "Espace vidéo de l'équipe insuffisant (" + gb(teamQuotaBytes) + " au total)");
        }
        FileStorage.MediaFamily family = switch (kind) {
            case AUDIO -> FileStorage.MediaFamily.AUDIO;
            case IMAGE -> FileStorage.MediaFamily.IMAGE;
            default -> FileStorage.MediaFamily.VIDEO;
        };
        String folder = (kind == Media.Kind.VIDEO ? "videos/" : "media/") + team.getId();
        FileStorage.StoredVideo stored = storage.saveMedia(family, folder, body, Math.min(maxBytes, room));
        Media m = new Media(team, kind, title, originalName, stored.path(), stored.contentType(), stored.sizeBytes(), probe, userId, now());
        media.save(m);
        audit.record(userId, kind == Media.Kind.VIDEO ? "VIDEO_UPLOADED" : "MEDIA_UPLOADED", null, "media=" + m.getId() + " bytes=" + stored.sizeBytes());
        return m;
    }

    public void delete(Media m, UUID userId) {
        m.delete(now());
        storage.delete(m.getStoredPath());
        audit.record(userId, "VIDEO_DELETED", null, "media=" + m.getId());
    }

    // ------------------------------------------------------------------ Annotations

    public VideoAnnotation saveAnnotation(VideoAnnotation a, AnnotationInput in, UUID userId) {
        Double durationS = a.getMedia().getDurationMs() == null ? null : a.getMedia().getDurationMs() / 1000.0;
        List<AnnotationOverlay.Content> overlays = new ArrayList<>();
        for (int i = 0; i < in.overlays().size(); i++) overlays.add(overlay(in.overlays().get(i), i, durationS));
        List<Marker> markers = new ArrayList<>(in.markers());
        for (Marker mk : markers) {
            if (durationS != null && mk.t() > durationS + 1) invalid("Marqueur « " + mk.label() + " » au-delà de la fin de la vidéo");
        }
        markers.sort(Comparator.comparingDouble(Marker::t));
        List<Caption> captions = new ArrayList<>(in.captions());
        for (Caption c : captions) {
            if (c.end() <= c.start()) invalid("Sous-titre « " + c.text() + " » : la fin doit suivre le début");
            if (durationS != null && c.start() > durationS + 1) invalid("Sous-titre « " + c.text() + " » au-delà de la fin de la vidéo");
        }
        captions.sort(Comparator.comparingDouble(Caption::start));
        if (in.commentaryMediaId() != null) {
            Media audio = media.findById(in.commentaryMediaId()).filter(x -> !x.isDeleted()).orElse(null);
            if (audio == null || audio.getKind() != Media.Kind.AUDIO || !audio.getTeamId().equals(a.getMedia().getTeamId())) {
                invalid("Piste de commentaire : son introuvable dans l'équipe");
            }
        }
        a.apply(in.title().trim(), in.interpolation() == null ? "smooth" : in.interpolation(), json.writeValueAsString(markers), overlays, now());
        a.setCommentary(in.commentaryMediaId(), in.commentaryOffset(), json.writeValueAsString(captions));
        audit.record(userId, "VIDEO_ANNOTATED", null, "annotation=" + a.getId());
        return a;
    }

    private AnnotationOverlay.Content overlay(OverlayInput o, int index, Double durationS) {
        String where = "Surimpression " + (index + 1) + (o.label() == null || o.label().isBlank() ? "" : " (« " + o.label() + " »)") + " : ";
        List<Keyframe> kf = new ArrayList<>(o.keyframes());
        kf.sort(Comparator.comparingDouble(Keyframe::t));
        Set<Long> times = new HashSet<>();
        for (Keyframe k : kf) {
            if (!times.add(Math.round(k.t() * 1000))) invalid(where + "deux images-clés au même instant");
            if (durationS != null && k.t() > durationS + 1) invalid(where + "image-clé au-delà de la fin de la vidéo");
        }
        if ("curve".equals(o.type()) && kf.size() < 2) invalid(where + "une courbe demande au moins deux images-clés");
        double size = o.size() == null ? ("curve".equals(o.type()) ? 4 : 22) : o.size();
        return new AnnotationOverlay.Content(o.type(), o.color(), size, blank(o.label()), o.style(), o.kind(), o.reveal(),
                json.writeValueAsString(kf));
    }

    public List<Keyframe> keyframes(String jsonText) { return json.readValue(jsonText, KEYFRAMES); }

    public List<Marker> markers(String jsonText) { return json.readValue(jsonText, MARKERS); }

    public List<Caption> captions(String jsonText) { return json.readValue(jsonText, CAPTIONS); }

    private static void invalid(String message) {
        throw new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "INVALID_OVERLAY", message);
    }

    private static String blank(String s) { return s == null || s.isBlank() ? null : s.trim(); }

    private static String gb(long bytes) {
        return bytes >= 1L << 30 ? (bytes >> 30) + " Go" : Math.max(1, bytes >> 20) + " Mo";
    }
}
