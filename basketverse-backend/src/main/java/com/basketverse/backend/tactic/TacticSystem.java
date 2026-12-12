package com.basketverse.backend.tactic;

import com.basketverse.backend.team.Team;
import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/** Système de jeu (§9 tactic_system) : fiche et étapes animées. {@code team == null} : système livré de la bibliothèque. */
@Entity
@Table(name = "tactic_system")
public class TacticSystem {

    public enum Category { OFFENSE, DEFENSE }

    public enum CourtMode { FULL, HALF }

    /** Champs descriptifs de la fiche (F-SYS-01). */
    public record Sheet(String name, Category category, String family, CourtMode courtMode, String objective,
                        String usageNotes, String advantages, String disadvantages, String vigilance) {}

    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "team_id")
    private Team team;

    @Column(name = "sport_code", nullable = false, length = 32)
    private String sportCode;

    @Column(nullable = false, length = 120)
    private String name;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private Category category;

    @Column(length = 60)
    private String family;

    @Enumerated(EnumType.STRING)
    @Column(name = "court_mode", nullable = false, length = 5)
    private CourtMode courtMode;

    @Column(length = 1000)
    private String objective;

    @Column(name = "usage_notes", length = 1000)
    private String usageNotes;

    @Column(length = 2000)
    private String advantages;

    @Column(length = 2000)
    private String disadvantages;

    @Column(length = 2000)
    private String vigilance;

    @Column(name = "source_id")
    private UUID sourceId;

    @Column(name = "created_by")
    private UUID createdBy;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Version
    @Column(nullable = false)
    private int version;

    /** Système livré : clé stable dans la bibliothèque du sport et version importée. */
    @Column(name = "library_key", length = 60)
    private String libraryKey;

    @Column(name = "library_version")
    private Integer libraryVersion;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    @OneToMany(mappedBy = "system", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("stepOrder ASC")
    private List<TacticStep> steps = new ArrayList<>();

    protected TacticSystem() {}

    public TacticSystem(Team team, String sportCode, Sheet sheet, UUID sourceId, UUID createdBy, Instant now) {
        this.id = UUID.randomUUID();
        this.team = team;
        this.sportCode = sportCode;
        this.sourceId = sourceId;
        this.createdBy = createdBy;
        this.createdAt = now;
        apply(sheet, now);
    }

    public void apply(Sheet s, Instant now) {
        this.name = s.name().trim();
        this.category = s.category();
        this.family = s.family();
        this.courtMode = s.courtMode();
        this.objective = s.objective();
        this.usageNotes = s.usageNotes();
        this.advantages = s.advantages();
        this.disadvantages = s.disadvantages();
        this.vigilance = s.vigilance();
        this.updatedAt = now;
    }

    /**
     * Remplace les étapes en réutilisant les lignes existantes : Hibernate insère avant de supprimer,
     * et la contrainte d'unicité (système, ordre) refuserait un remplacement complet.
     */
    public void replaceSteps(List<TacticStep.Content> contents) {
        for (int i = 0; i < contents.size(); i++) {
            if (i < steps.size()) steps.get(i).update(contents.get(i));
            else steps.add(new TacticStep(this, i, contents.get(i)));
        }
        while (steps.size() > contents.size()) steps.remove(steps.size() - 1);
    }

    public void touch(Instant now) { this.updatedAt = now; }

    public void markLibrary(String key, int version) {
        this.libraryKey = key;
        this.libraryVersion = version;
    }

    public String getLibraryKey() { return libraryKey; }
    public Integer getLibraryVersion() { return libraryVersion; }

    public void delete(Instant now) { this.deletedAt = now; }

    public UUID getId() { return id; }
    public Team getTeam() { return team; }
    public UUID getTeamId() { return team == null ? null : team.getId(); }
    public String getSportCode() { return sportCode; }
    public String getName() { return name; }
    public Category getCategory() { return category; }
    public String getFamily() { return family; }
    public CourtMode getCourtMode() { return courtMode; }
    public String getObjective() { return objective; }
    public String getUsageNotes() { return usageNotes; }
    public String getAdvantages() { return advantages; }
    public String getDisadvantages() { return disadvantages; }
    public String getVigilance() { return vigilance; }
    public UUID getSourceId() { return sourceId; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public int getVersion() { return version; }
    public boolean isDeleted() { return deletedAt != null; }
    public boolean isLibrary() { return team == null; }
    public List<TacticStep> getSteps() { return steps; }

    public Sheet sheet() {
        return new Sheet(name, category, family, courtMode, objective, usageNotes, advantages, disadvantages, vigilance);
    }
}
