package com.basketverse.backend.game;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/**
 * Événement de statistique d'un match (F-MAT-02 à 05) : un tir (réussi ou manqué) ou un compteur (rebond, passe…),
 * pour un joueur ou pour l'équipe. Facultativement : la période, le temps dans la vidéo du match (marqueur,
 * F-MAT-05) et la position sur le terrain (carte de tirs). Les statistiques sont calculées à partir de ces lignes.
 */
@Entity
@Table(name = "game_event")
public class GameEvent {

    public record Content(UUID playerId, String type, Boolean made, Integer period, Double videoT, Double x, Double y) {}

    @Id
    private UUID id;

    @Column(name = "game_id", nullable = false)
    private UUID gameId;

    @Column(name = "player_id")
    private UUID playerId;

    @Column(nullable = false, length = 40)
    private String type;

    private Boolean made;

    private Integer period;

    @Column(name = "video_t")
    private Double videoT;

    private Double x;

    private Double y;

    @Column(name = "created_by")
    private UUID createdBy;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    protected GameEvent() {}

    public GameEvent(UUID gameId, Content c, UUID createdBy, Instant now) {
        this.id = UUID.randomUUID();
        this.gameId = gameId;
        this.playerId = c.playerId();
        this.type = c.type();
        this.made = c.made();
        this.period = c.period();
        this.videoT = c.videoT();
        this.x = c.x();
        this.y = c.y();
        this.createdBy = createdBy;
        this.createdAt = now;
    }

    public void delete(Instant now) { this.deletedAt = now; }

    public UUID getId() { return id; }
    public UUID getGameId() { return gameId; }
    public UUID getPlayerId() { return playerId; }
    public String getType() { return type; }
    public Boolean getMade() { return made; }
    public Integer getPeriod() { return period; }
    public Double getVideoT() { return videoT; }
    public Double getX() { return x; }
    public Double getY() { return y; }
    public Instant getCreatedAt() { return createdAt; }
    public boolean isDeleted() { return deletedAt != null; }
}
