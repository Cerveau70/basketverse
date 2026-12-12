package com.basketverse.backend.rotation;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

import java.time.Instant;
import java.util.UUID;

/** Plan de rotation d'un match : document JSON (contraintes, cinq prévu et effectif par minute) validé par le serveur. */
@Entity
@Table(name = "rotation_plan")
public class RotationPlan {

    @Id
    @Column(name = "game_id")
    private UUID gameId;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String data;

    @Column(name = "updated_by")
    private UUID updatedBy;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Version
    @Column(nullable = false)
    private int version;

    protected RotationPlan() {}

    public RotationPlan(UUID gameId) {
        this.gameId = gameId;
    }

    public void store(String data, UUID userId, Instant now) {
        this.data = data;
        this.updatedBy = userId;
        this.updatedAt = now;
    }

    public UUID getGameId() { return gameId; }
    public String getData() { return data; }
    public Instant getUpdatedAt() { return updatedAt; }
    public int getVersion() { return version; }
}
