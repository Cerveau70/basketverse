package com.basketverse.backend.evaluation;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** Objectif personnalisé d'un joueur (F-SUI-04), éventuellement lié à une compétence et à une note cible. */
@Entity
@Table(name = "player_objective")
public class PlayerObjective {

    public enum Status { OPEN, DONE, ABANDONED }

    public record Content(String title, String description, String skillCode, Integer targetValue, LocalDate dueDate) {}

    @Id
    private UUID id;

    @Column(name = "player_id", nullable = false)
    private UUID playerId;

    @Column(name = "team_id", nullable = false)
    private UUID teamId;

    @Column(nullable = false, length = 160)
    private String title;

    @Column(length = 1000)
    private String description;

    @Column(name = "skill_code", length = 40)
    private String skillCode;

    @Column(name = "target_value")
    private Integer targetValue;

    @Column(name = "due_date")
    private LocalDate dueDate;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private Status status;

    @Column(name = "created_by")
    private UUID createdBy;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "completed_at")
    private Instant completedAt;

    @Version
    @Column(nullable = false)
    private int version;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    protected PlayerObjective() {}

    public PlayerObjective(UUID playerId, UUID teamId, UUID createdBy, Instant now) {
        this.id = UUID.randomUUID();
        this.playerId = playerId;
        this.teamId = teamId;
        this.createdBy = createdBy;
        this.createdAt = now;
        this.status = Status.OPEN;
    }

    public void apply(Content c, Instant now) {
        this.title = c.title();
        this.description = c.description();
        this.skillCode = c.skillCode();
        this.targetValue = c.targetValue();
        this.dueDate = c.dueDate();
        this.updatedAt = now;
    }

    public void setStatus(Status s, Instant now) {
        if (s == status) return;
        this.status = s;
        this.completedAt = s == Status.OPEN ? null : now;
        this.updatedAt = now;
    }

    public void delete(Instant now) { this.deletedAt = now; }

    public UUID getId() { return id; }
    public UUID getPlayerId() { return playerId; }
    public UUID getTeamId() { return teamId; }
    public String getTitle() { return title; }
    public String getDescription() { return description; }
    public String getSkillCode() { return skillCode; }
    public Integer getTargetValue() { return targetValue; }
    public LocalDate getDueDate() { return dueDate; }
    public Status getStatus() { return status; }
    public Instant getCompletedAt() { return completedAt; }
    public Instant getCreatedAt() { return createdAt; }
    public int getVersion() { return version; }
    public boolean isDeleted() { return deletedAt != null; }
}
