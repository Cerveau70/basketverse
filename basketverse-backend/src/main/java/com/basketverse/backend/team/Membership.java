package com.basketverse.backend.team;

import com.basketverse.backend.user.AppUser;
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
import java.util.UUID;

/** Rattachement d'un utilisateur à une équipe avec un rôle (un rôle par équipe, §4). */
@Entity
@Table(name = "membership")
public class Membership {

    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private AppUser user;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "team_id", nullable = false)
    private Team team;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private TeamRole role;

    /** Fiche joueur du compte (rôle PLAYER uniquement). */
    @Column(name = "player_id")
    private UUID playerId;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected Membership() {
    }

    public Membership(AppUser user, Team team, TeamRole role, UUID playerId) {
        if ((role == TeamRole.PLAYER) != (playerId != null)) {
            throw new IllegalArgumentException("Un compte joueur doit être relié à une fiche joueur, et seulement lui");
        }
        this.id = UUID.randomUUID();
        this.user = user;
        this.team = team;
        this.role = role;
        this.playerId = playerId;
        this.createdAt = Instant.now();
    }

    public UUID getId() { return id; }
    public AppUser getUser() { return user; }
    public Team getTeam() { return team; }
    public TeamRole getRole() { return role; }
    public UUID getPlayerId() { return playerId; }
}
