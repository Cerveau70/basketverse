package com.basketverse.backend.training;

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
import java.time.LocalDate;
import java.util.UUID;

/** Exercice assigné à un joueur pour l'auto-entraînement, avec suivi de réalisation (F-ENT-04). */
@Entity
@Table(name = "exercise_assignment")
public class ExerciseAssignment {

    public enum Status { ASSIGNED, DONE }

    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "exercise_id", nullable = false)
    private Exercise exercise;

    @Column(name = "player_id", nullable = false)
    private UUID playerId;

    @Column(name = "assigned_by")
    private UUID assignedBy;

    @Column(name = "assigned_at", nullable = false)
    private Instant assignedAt;

    @Column(name = "due_date")
    private LocalDate dueDate;

    @Column(length = 500)
    private String note;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private Status status;

    @Column(name = "completed_at")
    private Instant completedAt;

    @Column(name = "player_feedback", length = 500)
    private String playerFeedback;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    protected ExerciseAssignment() {}

    public ExerciseAssignment(Exercise exercise, UUID playerId, UUID assignedBy, LocalDate dueDate, String note, Instant now) {
        this.id = UUID.randomUUID();
        this.exercise = exercise;
        this.playerId = playerId;
        this.assignedBy = assignedBy;
        this.assignedAt = now;
        this.dueDate = dueDate;
        this.note = note;
        this.status = Status.ASSIGNED;
    }

    public void complete(boolean done, String feedback, Instant now) {
        this.status = done ? Status.DONE : Status.ASSIGNED;
        this.completedAt = done ? now : null;
        this.playerFeedback = feedback;
    }

    public void delete(Instant now) { this.deletedAt = now; }

    public UUID getId() { return id; }
    public Exercise getExercise() { return exercise; }
    public UUID getPlayerId() { return playerId; }
    public Instant getAssignedAt() { return assignedAt; }
    public LocalDate getDueDate() { return dueDate; }
    public String getNote() { return note; }
    public Status getStatus() { return status; }
    public Instant getCompletedAt() { return completedAt; }
    public String getPlayerFeedback() { return playerFeedback; }
    public boolean isDeleted() { return deletedAt != null; }
}
