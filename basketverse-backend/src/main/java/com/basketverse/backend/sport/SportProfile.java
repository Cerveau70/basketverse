package com.basketverse.backend.sport;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/** Profil de sport versionné (F-GEN-01) : la configuration JSON complète est conservée telle quelle. */
@Entity
@Table(name = "sport_profile")
public class SportProfile {

    @Id
    private UUID id;

    @Column(nullable = false, length = 32)
    private String code;

    @Column(nullable = false)
    private int version;

    @Column(nullable = false, length = 60)
    private String name;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String config;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected SportProfile() {
    }

    public SportProfile(String code, int version, String name, String config) {
        this.id = UUID.randomUUID();
        this.code = code;
        this.version = version;
        this.name = name;
        this.config = config;
        this.createdAt = Instant.now();
    }

    public UUID getId() { return id; }
    public String getCode() { return code; }
    public int getVersion() { return version; }
    public String getName() { return name; }
    public String getConfig() { return config; }
}
