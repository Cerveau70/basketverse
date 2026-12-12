package com.basketverse.backend.learning;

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

/**
 * Contenu réutilisable d'un parcours (F-GEN-06) : texte, vidéo, son, image, quiz, exercice ou schéma.
 * Chaque modification du corps crée une nouvelle version ({@link ContentVersion}) ; les anciennes restent consultables.
 */
@Entity
@Table(name = "content")
public class Content {

    public enum Kind { TEXT, VIDEO, AUDIO, IMAGE, QUIZ, EXERCISE, SCHEMA }

    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "team_id", nullable = false)
    private Team team;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private Kind kind;

    @Column(nullable = false, length = 120)
    private String title;

    @Column(name = "current_version", nullable = false)
    private int currentVersion;

    @Column(name = "created_by")
    private UUID createdBy;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    protected Content() {}

    public Content(Team team, Kind kind, String title, UUID createdBy, Instant now) {
        this.id = UUID.randomUUID();
        this.team = team;
        this.kind = kind;
        this.title = title;
        this.currentVersion = 0;
        this.createdBy = createdBy;
        this.createdAt = now;
        this.updatedAt = now;
    }

    /** Nouvelle version : numéro suivant. */
    public int nextVersion(Instant now) {
        this.currentVersion++;
        this.updatedAt = now;
        return currentVersion;
    }

    public void rename(String title, Instant now) {
        this.title = title;
        this.updatedAt = now;
    }

    public void delete(Instant now) { this.deletedAt = now; }

    public UUID getId() { return id; }
    public Team getTeam() { return team; }
    public UUID getTeamId() { return team.getId(); }
    public Kind getKind() { return kind; }
    public String getTitle() { return title; }
    public int getCurrentVersion() { return currentVersion; }
    public Instant getUpdatedAt() { return updatedAt; }
    public boolean isDeleted() { return deletedAt != null; }
}
