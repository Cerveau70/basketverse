package com.basketverse.backend.learning;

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
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/** Parcours d'auto-entraînement multimédia (F-GEN-03, §9 learning_path) : suite ordonnée de contenus. */
@Entity
@Table(name = "learning_path")
public class LearningPath {

    public record Header(String title, String description, String objective, boolean published) {}

    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "team_id", nullable = false)
    private Team team;

    @Column(nullable = false, length = 120)
    private String title;

    @Column(length = 2000)
    private String description;

    @Column(length = 1000)
    private String objective;

    @Column(nullable = false)
    private boolean published;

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

    @OneToMany(mappedBy = "path", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("stepOrder ASC")
    private List<PathStep> steps = new ArrayList<>();

    protected LearningPath() {}

    public LearningPath(Team team, UUID createdBy, Instant now) {
        this.id = UUID.randomUUID();
        this.team = team;
        this.createdBy = createdBy;
        this.createdAt = now;
    }

    /**
     * Met à jour l'en-tête et les étapes. Les étapes existantes sont conservées (leur identifiant porte la progression
     * des joueurs) quand le même contenu reste à la même place ; les autres sont recréées.
     */
    public void apply(Header h, List<PathStep.Content> contents, Instant now) {
        this.title = h.title();
        this.description = h.description();
        this.objective = h.objective();
        this.published = h.published();
        this.updatedAt = now;
        List<PathStep> kept = new ArrayList<>();
        for (int i = 0; i < contents.size(); i++) {
            PathStep.Content c = contents.get(i);
            PathStep existing = c.stepId() == null ? null
                    : steps.stream().filter(s -> s.getId().equals(c.stepId()) && s.getContent().getId().equals(c.content().getId())).findFirst().orElse(null);
            if (existing != null) {
                existing.update(i, c);
                kept.add(existing);
            } else {
                kept.add(new PathStep(this, i, c));
            }
        }
        steps.removeIf(s -> !kept.contains(s));
        for (PathStep s : kept) if (!steps.contains(s)) steps.add(s);
        steps.sort(java.util.Comparator.comparingInt(PathStep::getStepOrder));
    }

    public void delete(Instant now) { this.deletedAt = now; }

    public UUID getId() { return id; }
    public Team getTeam() { return team; }
    public UUID getTeamId() { return team.getId(); }
    public String getTitle() { return title; }
    public String getDescription() { return description; }
    public String getObjective() { return objective; }
    public boolean isPublished() { return published; }
    public int getVersion() { return version; }
    public Instant getUpdatedAt() { return updatedAt; }
    public boolean isDeleted() { return deletedAt != null; }
    public List<PathStep> getSteps() { return steps; }
}
