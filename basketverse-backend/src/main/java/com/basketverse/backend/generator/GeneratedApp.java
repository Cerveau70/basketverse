package com.basketverse.backend.generator;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/** Application générée par l'assistant (F-GEN-04) : un profil de sport, une équipe instanciée et sa configuration. */
@Entity
@Table(name = "generated_app")
public class GeneratedApp {

    @Id
    private UUID id;

    @Column(nullable = false, length = 80)
    private String name;

    @Column(name = "sport_code", nullable = false, length = 32)
    private String sportCode;

    @Column(name = "sport_version", nullable = false)
    private int sportVersion;

    @Column(name = "team_id", nullable = false)
    private UUID teamId;

    /** JSON : couleur d'accent, modules activés, contenus copiés. */
    @Column(nullable = false, columnDefinition = "TEXT")
    private String config;

    @Column(name = "created_by")
    private UUID createdBy;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected GeneratedApp() {}

    public GeneratedApp(String name, String sportCode, int sportVersion, UUID teamId, String config, UUID createdBy, Instant now) {
        this.id = UUID.randomUUID();
        this.name = name;
        this.sportCode = sportCode;
        this.sportVersion = sportVersion;
        this.teamId = teamId;
        this.config = config;
        this.createdBy = createdBy;
        this.createdAt = now;
    }

    public UUID getId() { return id; }
    public String getName() { return name; }
    public String getSportCode() { return sportCode; }
    public int getSportVersion() { return sportVersion; }
    public UUID getTeamId() { return teamId; }
    public String getConfig() { return config; }
    public Instant getCreatedAt() { return createdAt; }
}
