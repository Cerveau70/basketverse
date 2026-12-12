package com.basketverse.backend.training;

import com.basketverse.backend.team.Team;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** Programme hebdomadaire (F-ENT-03, §9 training_program) : une semaine, ses objectifs et ses séances. */
@Entity
@Table(name = "training_program")
public class TrainingProgram {

    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "team_id", nullable = false)
    private Team team;

    @Column(nullable = false, length = 120)
    private String name;

    /** Lundi de la semaine. */
    @Column(name = "week_start", nullable = false)
    private LocalDate weekStart;

    @Column(length = 1000)
    private String goals;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    protected TrainingProgram() {}

    public TrainingProgram(Team team, String name, LocalDate weekStart, String goals, Instant now) {
        this.id = UUID.randomUUID();
        this.team = team;
        this.createdAt = now;
        update(name, weekStart, goals);
    }

    public void update(String name, LocalDate weekStart, String goals) {
        this.name = name;
        this.weekStart = weekStart;
        this.goals = goals;
    }

    public void delete(Instant now) { this.deletedAt = now; }

    public UUID getId() { return id; }
    public UUID getTeamId() { return team.getId(); }
    public String getName() { return name; }
    public LocalDate getWeekStart() { return weekStart; }
    public String getGoals() { return goals; }
    public boolean isDeleted() { return deletedAt != null; }
}
