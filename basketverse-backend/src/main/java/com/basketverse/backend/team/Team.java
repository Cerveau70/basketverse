package com.basketverse.backend.team;

import com.basketverse.backend.sport.SportProfile;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "team")
public class Team {

    @Id
    private UUID id;

    @Column(nullable = false, length = 120)
    private String name;

    @Column(length = 60)
    private String category;

    @Column(length = 20)
    private String season;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "sport_profile_id", nullable = false)
    private SportProfile sportProfile;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    @Column(name = "logo_path", length = 300)
    private String logoPath;

    @Column(name = "logo_type", length = 40)
    private String logoType;

    protected Team() {
    }

    public Team(String name, String category, String season, SportProfile sportProfile) {
        this.id = UUID.randomUUID();
        this.name = name;
        this.category = category;
        this.season = season;
        this.sportProfile = sportProfile;
        this.createdAt = Instant.now();
    }

    public UUID getId() { return id; }
    public String getName() { return name; }
    public String getCategory() { return category; }
    public String getSeason() { return season; }
    public SportProfile getSportProfile() { return sportProfile; }
    public boolean isDeleted() { return deletedAt != null; }
    public String getLogoPath() { return logoPath; }
    public String getLogoType() { return logoType; }

    public void setLogo(String path, String type) {
        this.logoPath = path;
        this.logoType = type;
    }
}
