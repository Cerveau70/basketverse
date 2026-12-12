package com.basketverse.backend.tactic;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/** Historique d'utilisation d'un système de la bibliothèque (F-SYS-05) : consultation ou duplication. */
@Entity
@Table(name = "tactic_usage")
public class TacticUsage {

    public enum Action { VIEW, DUPLICATE }

    @Id
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "system_id", nullable = false)
    private UUID systemId;

    @Column(name = "team_id")
    private UUID teamId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private Action action;

    @Column(name = "used_at", nullable = false)
    private Instant usedAt;

    protected TacticUsage() {}

    public TacticUsage(UUID userId, UUID systemId, UUID teamId, Action action, Instant now) {
        this.id = UUID.randomUUID();
        this.userId = userId;
        this.systemId = systemId;
        this.teamId = teamId;
        this.action = action;
        this.usedAt = now;
    }

    public UUID getSystemId() { return systemId; }
    public Action getAction() { return action; }
    public Instant getUsedAt() { return usedAt; }
}
