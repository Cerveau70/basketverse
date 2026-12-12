package com.basketverse.backend.player;

import com.basketverse.backend.team.Team;
import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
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
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.UUID;

/**
 * Fiche joueur (F-EFF-01). {@code status} est le rôle dans l'effectif (titulaire ou remplaçant) ;
 * l'indisponibilité se déduit des absences enregistrées (F-EFF-04), voir {@link PlayerService#effectiveStatus}.
 * La valeur UNAVAILABLE n'est plus écrite : elle reste lisible pour les fiches créées en phase 1.
 */
@Entity
@Table(name = "player")
public class Player {

    public enum Status { STARTER, SUBSTITUTE, UNAVAILABLE }

    public enum Hand { LEFT, RIGHT, BOTH }

    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "team_id", nullable = false)
    private Team team;

    @Column(name = "first_name", nullable = false, length = 80)
    private String firstName;

    @Column(name = "last_name", nullable = false, length = 80)
    private String lastName;

    @Column(name = "photo_url", length = 500)
    private String photoUrl;

    @Column(name = "jersey_number")
    private Integer jerseyNumber;

    @Column(name = "height_cm")
    private Integer heightCm;

    @Enumerated(EnumType.STRING)
    @Column(name = "dominant_hand", length = 10)
    private Hand dominantHand;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Status status;

    @Column(name = "joined_on")
    private LocalDate joinedOn;

    @Column(columnDefinition = "TEXT")
    private String strengths;

    @Column(columnDefinition = "TEXT")
    private String weaknesses;

    @Column(columnDefinition = "TEXT")
    private String objectives;

    @Column(name = "photo_path", length = 300)
    private String photoPath;

    @Column(name = "photo_type", length = 40)
    private String photoType;

    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "player_position", joinColumns = @JoinColumn(name = "player_id"))
    private Set<PlayerPosition> positions = new LinkedHashSet<>();

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    protected Player() {
    }

    public Player(Team team, String firstName, String lastName, Integer jerseyNumber, Integer heightCm,
                  Hand dominantHand, Status status, LocalDate joinedOn) {
        this.id = UUID.randomUUID();
        this.team = team;
        this.firstName = firstName;
        this.lastName = lastName;
        this.jerseyNumber = jerseyNumber;
        this.heightCm = heightCm;
        this.dominantHand = dominantHand;
        this.status = status;
        this.joinedOn = joinedOn;
        this.createdAt = Instant.now();
    }

    public Player addPosition(String code, boolean main) {
        positions.add(new PlayerPosition(code, main));
        return this;
    }

    public void describe(String strengths, String weaknesses) {
        this.strengths = strengths;
        this.weaknesses = weaknesses;
    }

    /** Mise à jour complète de la fiche (les règles sont vérifiées par PlayerService). */
    public void update(String firstName, String lastName, Integer jerseyNumber, Integer heightCm, Hand dominantHand,
                       Status status, LocalDate joinedOn, String strengths, String weaknesses, String objectives) {
        this.firstName = firstName;
        this.lastName = lastName;
        this.jerseyNumber = jerseyNumber;
        this.heightCm = heightCm;
        this.dominantHand = dominantHand;
        this.status = status;
        this.joinedOn = joinedOn;
        this.strengths = strengths;
        this.weaknesses = weaknesses;
        this.objectives = objectives;
    }

    public void replacePositions(java.util.Collection<PlayerPosition> next) {
        positions.clear();
        positions.addAll(next);
    }

    public void setPhoto(String path, String type) {
        this.photoPath = path;
        this.photoType = type;
    }

    public void delete() {
        this.deletedAt = Instant.now();
    }

    public UUID getId() { return id; }
    public Team getTeam() { return team; }
    public String getFirstName() { return firstName; }
    public String getLastName() { return lastName; }
    public String getPhotoUrl() { return photoUrl; }
    public Integer getJerseyNumber() { return jerseyNumber; }
    public Integer getHeightCm() { return heightCm; }
    public Hand getDominantHand() { return dominantHand; }
    public Status getStatus() { return status; }
    public LocalDate getJoinedOn() { return joinedOn; }
    public String getStrengths() { return strengths; }
    public String getWeaknesses() { return weaknesses; }
    public String getObjectives() { return objectives; }
    public String getPhotoPath() { return photoPath; }
    public String getPhotoType() { return photoType; }
    public Set<PlayerPosition> getPositions() { return positions; }
    public boolean isDeleted() { return deletedAt != null; }
}
