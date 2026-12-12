package com.basketverse.backend.video;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

import java.util.UUID;

/** Surimpression (§9 overlay) : point ou courbe, images-clés (x, y, t) en JSON. */
@Entity
@Table(name = "overlay")
public class AnnotationOverlay {

    public record Content(String type, String color, double size, String label, String style, String kind, String reveal, String keyframesJson) {}

    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "annotation_id", nullable = false)
    private VideoAnnotation annotation;

    @Column(name = "overlay_order", nullable = false)
    private int overlayOrder;

    @Column(nullable = false, length = 10)
    private String type;

    @Column(nullable = false, length = 7)
    private String color;

    @Column(nullable = false)
    private double size;

    @Column(length = 40)
    private String label;

    @Column(length = 10)
    private String style;

    @Column(length = 10)
    private String kind;

    @Column(length = 12)
    private String reveal;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String keyframes;

    protected AnnotationOverlay() {}

    AnnotationOverlay(VideoAnnotation annotation, int order, Content c) {
        this.id = UUID.randomUUID();
        this.annotation = annotation;
        this.overlayOrder = order;
        this.type = c.type();
        this.color = c.color();
        this.size = c.size();
        this.label = c.label();
        this.style = c.style();
        this.kind = c.kind();
        this.reveal = c.reveal();
        this.keyframes = c.keyframesJson();
    }

    public UUID getId() { return id; }
    public Content content() { return new Content(type, color, size, label, style, kind, reveal, keyframes); }
}
