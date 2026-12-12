package com.basketverse.backend.tactic;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;

import java.io.Serializable;
import java.time.Instant;
import java.util.UUID;

/** Système mis en favori par un utilisateur (F-SYS-05). */
@Entity
@Table(name = "tactic_favorite")
public class TacticFavorite {

    @Embeddable
    public record Key(@Column(name = "user_id") UUID userId, @Column(name = "system_id") UUID systemId) implements Serializable {}

    @EmbeddedId
    private Key id;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected TacticFavorite() {}

    public TacticFavorite(UUID userId, UUID systemId, Instant now) {
        this.id = new Key(userId, systemId);
        this.createdAt = now;
    }

    public Key getId() { return id; }
}
