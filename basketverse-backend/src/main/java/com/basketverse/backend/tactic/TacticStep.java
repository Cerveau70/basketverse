package com.basketverse.backend.tactic;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

import java.util.UUID;

/** Étape d'un système (§9 tactic_step) : éléments et tracés sérialisés en JSON, déjà validés par le service. */
@Entity
@Table(name = "tactic_step")
public class TacticStep {

    /** Contenu d'une étape, JSON compris. */
    public record Content(String label, String note, int durationMs, String elementsJson, String drawingsJson) {}

    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "system_id", nullable = false)
    private TacticSystem system;

    @Column(name = "step_order", nullable = false)
    private int stepOrder;

    @Column(length = 80)
    private String label;

    @Column(length = 500)
    private String note;

    @Column(name = "duration_ms", nullable = false)
    private int durationMs;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String elements;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String drawings;

    protected TacticStep() {}

    TacticStep(TacticSystem system, int order, Content c) {
        this.id = UUID.randomUUID();
        this.system = system;
        this.stepOrder = order;
        update(c);
    }

    void update(Content c) {
        this.label = c.label();
        this.note = c.note();
        this.durationMs = c.durationMs();
        this.elements = c.elementsJson();
        this.drawings = c.drawingsJson();
    }

    public int getStepOrder() { return stepOrder; }

    public Content content() { return new Content(label, note, durationMs, elements, drawings); }
}
