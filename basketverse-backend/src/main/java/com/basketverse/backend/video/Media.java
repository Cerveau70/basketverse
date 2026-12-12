package com.basketverse.backend.video;

import com.basketverse.backend.team.Team;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/** Média stocké hors base (§9 media). En phase 6a : vidéos d'analyse (F-VID-01). */
@Entity
@Table(name = "media")
public class Media {

    public enum Kind { VIDEO, AUDIO, IMAGE, DOC }

    /** Métadonnées techniques mesurées par le client (lecteur du navigateur ou FFmpeg du desktop). */
    public record Probe(Long durationMs, Integer width, Integer height, Double fps) {}

    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "team_id", nullable = false)
    private Team team;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private Kind kind;

    @Column(nullable = false, length = 160)
    private String title;

    @Column(name = "original_name", length = 255)
    private String originalName;

    @Column(name = "stored_path", nullable = false, length = 500)
    private String storedPath;

    @Column(name = "content_type", nullable = false, length = 60)
    private String contentType;

    @Column(name = "size_bytes", nullable = false)
    private long sizeBytes;

    @Column(name = "duration_ms")
    private Long durationMs;

    private Integer width;
    private Integer height;
    private Double fps;

    @Column(name = "consent_confirmed", nullable = false)
    private boolean consentConfirmed;

    @Column(name = "owner_id")
    private UUID ownerId;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    protected Media() {}

    public Media(Team team, Kind kind, String title, String originalName, String storedPath, String contentType, long sizeBytes,
                 Probe probe, UUID ownerId, Instant now) {
        this.id = UUID.randomUUID();
        this.team = team;
        this.kind = kind;
        this.title = title;
        this.originalName = originalName;
        this.storedPath = storedPath;
        this.contentType = contentType;
        this.sizeBytes = sizeBytes;
        this.durationMs = probe.durationMs();
        this.width = probe.width();
        this.height = probe.height();
        this.fps = probe.fps();
        this.consentConfirmed = true;
        this.ownerId = ownerId;
        this.createdAt = now;
    }

    public void rename(String title) { this.title = title; }

    public void delete(Instant now) { this.deletedAt = now; }

    public UUID getId() { return id; }
    public UUID getTeamId() { return team.getId(); }
    public Kind getKind() { return kind; }
    public String getTitle() { return title; }
    public String getOriginalName() { return originalName; }
    public String getStoredPath() { return storedPath; }
    public String getContentType() { return contentType; }
    public long getSizeBytes() { return sizeBytes; }
    public Long getDurationMs() { return durationMs; }
    public Integer getWidth() { return width; }
    public Integer getHeight() { return height; }
    public Double getFps() { return fps; }
    public boolean isConsentConfirmed() { return consentConfirmed; }
    public UUID getOwnerId() { return ownerId; }
    public Instant getCreatedAt() { return createdAt; }
    public boolean isDeleted() { return deletedAt != null; }
}
