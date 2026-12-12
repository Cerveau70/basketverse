package com.basketverse.backend.game;

import com.basketverse.backend.team.Team;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/** Adversaire d'une équipe (F-MAT-01), réutilisé d'un match à l'autre. */
@Entity
@Table(name = "opponent")
public class Opponent {

    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "team_id", nullable = false)
    private Team team;

    @Column(nullable = false, length = 120)
    private String name;

    @Column(length = 120)
    private String city;

    @Column(length = 2000)
    private String notes;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    protected Opponent() {}

    public Opponent(Team team, String name, Instant now) {
        this.id = UUID.randomUUID();
        this.team = team;
        this.name = name;
        this.createdAt = now;
    }

    public UUID getId() { return id; }
    public Team getTeam() { return team; }
    public String getName() { return name; }
    public String getCity() { return city; }
    public String getNotes() { return notes; }
    public boolean isDeleted() { return deletedAt != null; }
}
