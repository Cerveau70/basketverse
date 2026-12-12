package com.basketverse.backend.training;

import com.basketverse.backend.team.Team;
import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/** Séance d'entraînement (F-ENT-01, §9 training_session) : blocs ordonnés, chacun dans une phase du profil. */
@Entity
@Table(name = "training_session")
public class TrainingSession {

    public record Header(LocalDate date, LocalTime startTime, String title, String place, String notes, UUID programId) {}

    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "team_id", nullable = false)
    private Team team;

    @Column(name = "program_id")
    private UUID programId;

    @Column(name = "session_date", nullable = false)
    private LocalDate date;

    @Column(name = "start_time")
    private LocalTime startTime;

    @Column(nullable = false, length = 120)
    private String title;

    @Column(length = 120)
    private String place;

    @Column(length = 1000)
    private String notes;

    @Column(name = "created_by")
    private UUID createdBy;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Version
    @Column(nullable = false)
    private int version;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    @OneToMany(mappedBy = "session", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("blockOrder ASC")
    private List<SessionBlock> blocks = new ArrayList<>();

    protected TrainingSession() {}

    public TrainingSession(Team team, UUID createdBy, Instant now) {
        this.id = UUID.randomUUID();
        this.team = team;
        this.createdBy = createdBy;
        this.createdAt = now;
    }

    public void apply(Header h, List<SessionBlock.Content> blocks, Instant now) {
        this.date = h.date();
        this.startTime = h.startTime();
        this.title = h.title();
        this.place = h.place();
        this.notes = h.notes();
        this.programId = h.programId();
        this.updatedAt = now;
        this.blocks.clear();
        for (int i = 0; i < blocks.size(); i++) this.blocks.add(new SessionBlock(this, i, blocks.get(i)));
    }

    public void delete(Instant now) { this.deletedAt = now; }

    /** Durée totale calculée (F-ENT-03). */
    public int totalMinutes() { return blocks.stream().mapToInt(b -> b.content().durationMin()).sum(); }

    public UUID getId() { return id; }
    public UUID getTeamId() { return team.getId(); }
    public Team getTeam() { return team; }
    public UUID getProgramId() { return programId; }
    public LocalDate getDate() { return date; }
    public LocalTime getStartTime() { return startTime; }
    public String getTitle() { return title; }
    public String getPlace() { return place; }
    public String getNotes() { return notes; }
    public int getVersion() { return version; }
    public Instant getUpdatedAt() { return updatedAt; }
    public boolean isDeleted() { return deletedAt != null; }
    public List<SessionBlock> getBlocks() { return blocks; }
}
