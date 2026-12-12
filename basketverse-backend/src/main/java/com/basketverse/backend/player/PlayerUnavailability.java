package com.basketverse.backend.player;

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
import java.time.LocalDate;
import java.util.UUID;

/** Absence ou indisponibilité d'un joueur (F-EFF-04). */
@Entity
@Table(name = "player_unavailability")
public class PlayerUnavailability {

    public enum Reason { INJURY, ILLNESS, SUSPENSION, PERSONAL, SELECTION, OTHER }

    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "player_id", nullable = false)
    private Player player;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Reason reason;

    @Column(length = 500)
    private String note;

    @Column(name = "start_date", nullable = false)
    private LocalDate startDate;

    @Column(name = "end_date")
    private LocalDate endDate;

    @Column(name = "expected_return")
    private LocalDate expectedReturn;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected PlayerUnavailability() {
    }

    public PlayerUnavailability(Player player, Reason reason, String note, LocalDate startDate, LocalDate endDate, LocalDate expectedReturn) {
        this.id = UUID.randomUUID();
        this.player = player;
        this.createdAt = Instant.now();
        update(reason, note, startDate, endDate, expectedReturn);
    }

    public void update(Reason reason, String note, LocalDate startDate, LocalDate endDate, LocalDate expectedReturn) {
        this.reason = reason;
        this.note = note;
        this.startDate = startDate;
        this.endDate = endDate;
        this.expectedReturn = expectedReturn;
    }

    /** Active à cette date : commencée et pas encore terminée (fin incluse). */
    public boolean isActiveOn(LocalDate day) {
        return !startDate.isAfter(day) && (endDate == null || !endDate.isBefore(day));
    }

    public UUID getId() { return id; }
    public Player getPlayer() { return player; }
    public Reason getReason() { return reason; }
    public String getNote() { return note; }
    public LocalDate getStartDate() { return startDate; }
    public LocalDate getEndDate() { return endDate; }
    public LocalDate getExpectedReturn() { return expectedReturn; }
}
