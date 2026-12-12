package com.basketverse.backend.game;

import com.basketverse.backend.team.Team;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.UUID;

/** Match d'une équipe (F-MAT-01) : adversaire, date, lieu, compétition. Les rotations s'y rattachent (F-ROT). */
@Entity
@Table(name = "game")
public class Game {

    public record Header(Opponent opponent, LocalDate date, LocalTime startTime, String place, boolean home, String competition, String notes) {}

    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "team_id", nullable = false)
    private Team team;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "opponent_id", nullable = false)
    private Opponent opponent;

    @Column(name = "game_date", nullable = false)
    private LocalDate date;

    @Column(name = "start_time")
    private LocalTime startTime;

    @Column(length = 120)
    private String place;

    @Column(nullable = false)
    private boolean home;

    @Column(length = 120)
    private String competition;

    @Column(length = 2000)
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

    @Column(name = "our_score")
    private Integer ourScore;

    @Column(name = "their_score")
    private Integer theirScore;

    /** Plan de match (stratégies, objectifs collectifs) : document JSON validé par le serveur. */
    @Column(columnDefinition = "TEXT")
    private String plan;

    /** Temps de jeu saisi à la main (joueur → minutes), quand la rotation n'a pas de réalisé. */
    @Column(columnDefinition = "TEXT")
    private String minutes;

    @Column(name = "video_media_id")
    private UUID videoMediaId;

    protected Game() {}

    public Game(Team team, UUID createdBy, Instant now) {
        this.id = UUID.randomUUID();
        this.team = team;
        this.createdBy = createdBy;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public void apply(Header h, Instant now) {
        this.opponent = h.opponent();
        this.date = h.date();
        this.startTime = h.startTime();
        this.place = h.place();
        this.home = h.home();
        this.competition = h.competition();
        this.notes = h.notes();
        this.updatedAt = now;
    }

    public void delete(Instant now) { this.deletedAt = now; }

    public void setResult(Integer ours, Integer theirs, Instant now) { this.ourScore = ours; this.theirScore = theirs; this.updatedAt = now; }
    public void setPlan(String plan, Instant now) { this.plan = plan; this.updatedAt = now; }
    public void setMinutes(String minutes, Instant now) { this.minutes = minutes; this.updatedAt = now; }
    public void setVideoMediaId(UUID id, Instant now) { this.videoMediaId = id; this.updatedAt = now; }

    public Integer getOurScore() { return ourScore; }
    public Integer getTheirScore() { return theirScore; }
    public String getPlan() { return plan; }
    public String getMinutes() { return minutes; }
    public UUID getVideoMediaId() { return videoMediaId; }

    public UUID getId() { return id; }
    public Team getTeam() { return team; }
    public Opponent getOpponent() { return opponent; }
    public LocalDate getDate() { return date; }
    public LocalTime getStartTime() { return startTime; }
    public String getPlace() { return place; }
    public boolean isHome() { return home; }
    public String getCompetition() { return competition; }
    public String getNotes() { return notes; }
    public int getVersion() { return version; }
    public boolean isDeleted() { return deletedAt != null; }
}
