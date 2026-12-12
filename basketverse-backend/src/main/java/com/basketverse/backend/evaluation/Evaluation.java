package com.basketverse.backend.evaluation;

import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.MapKeyColumn;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

import java.time.Instant;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

/** Évaluation d'un joueur à une date (F-SUI-01, F-SUI-02) : une note par compétence évaluée. */
@Entity
@Table(name = "evaluation")
public class Evaluation {

    @Id
    private UUID id;

    @Column(name = "player_id", nullable = false)
    private UUID playerId;

    @Column(name = "team_id", nullable = false)
    private UUID teamId;

    @Column(name = "eval_date", nullable = false)
    private LocalDate date;

    @Column(name = "evaluator_id")
    private UUID evaluatorId;

    @Column(length = 2000)
    private String notes;

    /** Compétence (code du profil) → note. */
    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "evaluation_score", joinColumns = @JoinColumn(name = "evaluation_id"))
    @MapKeyColumn(name = "skill_code", length = 40)
    @Column(name = "score", nullable = false)
    private Map<String, Integer> scores = new HashMap<>();

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Version
    @Column(nullable = false)
    private int version;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    protected Evaluation() {}

    public Evaluation(UUID playerId, UUID teamId, UUID evaluatorId, Instant now) {
        this.id = UUID.randomUUID();
        this.playerId = playerId;
        this.teamId = teamId;
        this.evaluatorId = evaluatorId;
        this.createdAt = now;
    }

    public void apply(LocalDate date, String notes, Map<String, Integer> scores, Instant now) {
        this.date = date;
        this.notes = notes;
        this.scores.clear();
        this.scores.putAll(scores);
        this.updatedAt = now;
    }

    public void delete(Instant now) { this.deletedAt = now; }

    public UUID getId() { return id; }
    public UUID getPlayerId() { return playerId; }
    public UUID getTeamId() { return teamId; }
    public LocalDate getDate() { return date; }
    public UUID getEvaluatorId() { return evaluatorId; }
    public String getNotes() { return notes; }
    public Map<String, Integer> getScores() { return scores; }
    public int getVersion() { return version; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Instant getCreatedAt() { return createdAt; }
    public boolean isDeleted() { return deletedAt != null; }
}
