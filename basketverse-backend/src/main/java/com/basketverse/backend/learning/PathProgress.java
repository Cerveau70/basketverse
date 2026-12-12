package com.basketverse.backend.learning;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/** Progression d'un joueur sur une étape (F-GEN-07) : temps passé, résultat de quiz, réalisation. */
@Entity
@Table(name = "path_progress")
public class PathProgress {

    public enum Status { IN_PROGRESS, DONE }

    @Id
    private UUID id;

    @Column(name = "path_id", nullable = false)
    private UUID pathId;

    @Column(name = "step_id", nullable = false)
    private UUID stepId;

    @Column(name = "player_id", nullable = false)
    private UUID playerId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 12)
    private Status status;

    @Column(name = "seconds_spent", nullable = false)
    private int secondsSpent;

    @Column(name = "quiz_score")
    private Integer quizScore;

    @Column(name = "quiz_total")
    private Integer quizTotal;

    @Column(nullable = false)
    private int attempts;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "completed_at")
    private Instant completedAt;

    protected PathProgress() {}

    public PathProgress(UUID pathId, UUID stepId, UUID playerId, Instant now) {
        this.id = UUID.randomUUID();
        this.pathId = pathId;
        this.stepId = stepId;
        this.playerId = playerId;
        this.status = Status.IN_PROGRESS;
        this.updatedAt = now;
    }

    public void addTime(int seconds, Instant now) {
        this.secondsSpent += seconds;
        this.updatedAt = now;
    }

    public void quiz(int score, int total, boolean passed, Instant now) {
        this.attempts++;
        // le meilleur résultat est conservé
        if (quizScore == null || score > quizScore) {
            this.quizScore = score;
            this.quizTotal = total;
        }
        if (passed) complete(now);
        this.updatedAt = now;
    }

    public void complete(Instant now) {
        if (status != Status.DONE) {
            this.status = Status.DONE;
            this.completedAt = now;
        }
        this.updatedAt = now;
    }

    public UUID getStepId() { return stepId; }
    public UUID getPlayerId() { return playerId; }
    public Status getStatus() { return status; }
    public int getSecondsSpent() { return secondsSpent; }
    public Integer getQuizScore() { return quizScore; }
    public Integer getQuizTotal() { return quizTotal; }
    public int getAttempts() { return attempts; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Instant getCompletedAt() { return completedAt; }
}
