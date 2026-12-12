package com.basketverse.backend.training;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

import java.util.UUID;

/** Bloc d'une séance (§9 session_block) : une phase, un exercice de la bibliothèque ou un bloc libre, une durée. */
@Entity
@Table(name = "session_block")
public class SessionBlock {

    public record Content(String phaseCode, UUID exerciseId, String title, int durationMin, String notes) {}

    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "session_id", nullable = false)
    private TrainingSession session;

    @Column(name = "block_order", nullable = false)
    private int blockOrder;

    @Column(name = "phase_code", nullable = false, length = 40)
    private String phaseCode;

    @Column(name = "exercise_id")
    private UUID exerciseId;

    @Column(length = 120)
    private String title;

    @Column(name = "duration_min", nullable = false)
    private int durationMin;

    @Column(length = 500)
    private String notes;

    protected SessionBlock() {}

    SessionBlock(TrainingSession session, int order, Content c) {
        this.id = UUID.randomUUID();
        this.session = session;
        this.blockOrder = order;
        this.phaseCode = c.phaseCode();
        this.exerciseId = c.exerciseId();
        this.title = c.title();
        this.durationMin = c.durationMin();
        this.notes = c.notes();
    }

    public UUID getId() { return id; }
    public Content content() { return new Content(phaseCode, exerciseId, title, durationMin, notes); }
}
