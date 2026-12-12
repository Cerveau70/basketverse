package com.basketverse.backend.player;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/** Événement de l'historique d'une fiche joueur (F-EFF-01). */
@Entity
@Table(name = "player_history")
public class PlayerHistory {

    @Id
    private UUID id;

    @Column(name = "player_id", nullable = false)
    private UUID playerId;

    @Column(name = "user_id")
    private UUID userId;

    @Column(name = "occurred_at", nullable = false)
    private Instant occurredAt;

    @Column(nullable = false, length = 30)
    private String kind;

    @Column(nullable = false, length = 500)
    private String summary;

    protected PlayerHistory() {
    }

    public PlayerHistory(UUID playerId, UUID userId, String kind, String summary) {
        this.id = UUID.randomUUID();
        this.playerId = playerId;
        this.userId = userId;
        this.occurredAt = Instant.now();
        this.kind = kind;
        this.summary = summary.length() > 500 ? summary.substring(0, 500) : summary;
    }

    public UUID getId() { return id; }
    public UUID getUserId() { return userId; }
    public Instant getOccurredAt() { return occurredAt; }
    public String getKind() { return kind; }
    public String getSummary() { return summary; }
}
