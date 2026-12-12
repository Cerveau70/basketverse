package com.basketverse.backend.training;

import com.basketverse.backend.team.Team;
import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.UUID;

/** Exercice de la bibliothèque de l'équipe (F-ENT-02, §9 exercise). */
@Entity
@Table(name = "exercise")
public class Exercise {

    /** Fiche de l'exercice, codes de compétences et de matériel déjà vérifiés contre le profil. */
    public record Content(String name, String description, String objective, int durationMin, Integer playersMin, Integer playersMax,
                          int difficulty, String instructions, String successCriteria, UUID tacticSystemId, UUID mediaId,
                          Set<String> skills, Set<String> equipment) {}

    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "team_id", nullable = false)
    private Team team;

    @Column(nullable = false, length = 120)
    private String name;
    @Column(length = 2000)
    private String description;
    @Column(length = 1000)
    private String objective;
    @Column(name = "duration_min", nullable = false)
    private int durationMin;
    @Column(name = "players_min")
    private Integer playersMin;
    @Column(name = "players_max")
    private Integer playersMax;
    @Column(nullable = false)
    private int difficulty;
    @Column(length = 2000)
    private String instructions;
    @Column(name = "success_criteria", length = 1000)
    private String successCriteria;
    @Column(name = "tactic_system_id")
    private UUID tacticSystemId;
    @Column(name = "media_id")
    private UUID mediaId;

    @ElementCollection
    @CollectionTable(name = "exercise_skill", joinColumns = @JoinColumn(name = "exercise_id"))
    @Column(name = "skill_code", length = 40)
    private Set<String> skills = new LinkedHashSet<>();

    @ElementCollection
    @CollectionTable(name = "exercise_equipment", joinColumns = @JoinColumn(name = "exercise_id"))
    @Column(name = "equipment_code", length = 40)
    private Set<String> equipment = new LinkedHashSet<>();

    @Column(name = "created_by")
    private UUID createdBy;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
    @Column(name = "deleted_at")
    private Instant deletedAt;

    protected Exercise() {}

    public Exercise(Team team, Content c, UUID createdBy, Instant now) {
        this.id = UUID.randomUUID();
        this.team = team;
        this.createdBy = createdBy;
        this.createdAt = now;
        apply(c, now);
    }

    public void apply(Content c, Instant now) {
        this.name = c.name();
        this.description = c.description();
        this.objective = c.objective();
        this.durationMin = c.durationMin();
        this.playersMin = c.playersMin();
        this.playersMax = c.playersMax();
        this.difficulty = c.difficulty();
        this.instructions = c.instructions();
        this.successCriteria = c.successCriteria();
        this.tacticSystemId = c.tacticSystemId();
        this.mediaId = c.mediaId();
        this.skills.clear();
        this.skills.addAll(c.skills());
        this.equipment.clear();
        this.equipment.addAll(c.equipment());
        this.updatedAt = now;
    }

    public void delete(Instant now) { this.deletedAt = now; }

    public UUID getId() { return id; }
    public Team getTeam() { return team; }
    public UUID getTeamId() { return team.getId(); }
    public boolean isDeleted() { return deletedAt != null; }
    public Instant getUpdatedAt() { return updatedAt; }

    public Content content() {
        return new Content(name, description, objective, durationMin, playersMin, playersMax, difficulty, instructions, successCriteria,
                tacticSystemId, mediaId, Set.copyOf(skills), Set.copyOf(equipment));
    }
}
