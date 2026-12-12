package com.basketverse.backend.video;

import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/** Annotation d'une vidéo (§9 video_annotation) : surimpressions et marqueurs temporels. */
@Entity
@Table(name = "video_annotation")
public class VideoAnnotation {

    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "media_id", nullable = false)
    private Media media;

    @Column(name = "author_id")
    private UUID authorId;

    @Column(nullable = false, length = 120)
    private String title;

    @Column(nullable = false, length = 10)
    private String interpolation;

    /** Marqueurs temporels (F-VID-02), JSON validé par le service. */
    @Column(nullable = false, columnDefinition = "TEXT")
    private String markers;

    /** Piste sonore de commentaire (F-VID-09) et décalage en secondes par rapport à la vidéo. */
    @Column(name = "commentary_media_id")
    private UUID commentaryMediaId;

    @Column(name = "commentary_offset", nullable = false)
    private double commentaryOffset;

    /** Sous-titres pédagogiques (F-VID-09), JSON validé par le service. */
    @Column(nullable = false, columnDefinition = "TEXT")
    private String captions = "[]";

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Version
    @Column(nullable = false)
    private int version;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    @OneToMany(mappedBy = "annotation", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("overlayOrder ASC")
    private List<AnnotationOverlay> overlays = new ArrayList<>();

    protected VideoAnnotation() {}

    public VideoAnnotation(Media media, UUID authorId, Instant now) {
        this.id = UUID.randomUUID();
        this.media = media;
        this.authorId = authorId;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public void apply(String title, String interpolation, String markersJson, List<AnnotationOverlay.Content> overlays, Instant now) {
        this.title = title;
        this.interpolation = interpolation;
        this.markers = markersJson;
        this.updatedAt = now;
        this.overlays.clear();
        for (int i = 0; i < overlays.size(); i++) this.overlays.add(new AnnotationOverlay(this, i, overlays.get(i)));
    }

    public void setCommentary(UUID mediaId, double offset, String captionsJson) {
        this.commentaryMediaId = mediaId;
        this.commentaryOffset = offset;
        this.captions = captionsJson;
    }

    public void delete(Instant now) { this.deletedAt = now; }

    public UUID getCommentaryMediaId() { return commentaryMediaId; }
    public double getCommentaryOffset() { return commentaryOffset; }
    public String getCaptions() { return captions; }

    public UUID getId() { return id; }
    public Media getMedia() { return media; }
    public UUID getAuthorId() { return authorId; }
    public String getTitle() { return title; }
    public String getInterpolation() { return interpolation; }
    public String getMarkers() { return markers; }
    public Instant getUpdatedAt() { return updatedAt; }
    public int getVersion() { return version; }
    public boolean isDeleted() { return deletedAt != null; }
    public List<AnnotationOverlay> getOverlays() { return overlays; }
}
