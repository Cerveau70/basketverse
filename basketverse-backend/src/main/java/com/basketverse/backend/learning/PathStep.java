package com.basketverse.backend.learning;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

import java.util.UUID;

/** Étape d'un parcours (§9 path_step) : un contenu, éventuellement épinglé à une version, et une durée minimale. */
@Entity
@Table(name = "path_step")
public class PathStep {

    public record Content(UUID stepId, com.basketverse.backend.learning.Content content, Integer pinnedVersion, String title, int minSeconds) {}

    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "path_id", nullable = false)
    private LearningPath path;

    @Column(name = "step_order", nullable = false)
    private int stepOrder;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "content_id", nullable = false)
    private com.basketverse.backend.learning.Content content;

    /** Null : toujours la dernière version du contenu. */
    @Column(name = "content_version")
    private Integer contentVersion;

    @Column(length = 120)
    private String title;

    @Column(name = "min_seconds", nullable = false)
    private int minSeconds;

    protected PathStep() {}

    PathStep(LearningPath path, int order, Content c) {
        this.id = UUID.randomUUID();
        this.path = path;
        update(order, c);
    }

    void update(int order, Content c) {
        this.stepOrder = order;
        this.content = c.content();
        this.contentVersion = c.pinnedVersion();
        this.title = c.title();
        this.minSeconds = c.minSeconds();
    }

    public UUID getId() { return id; }
    public int getStepOrder() { return stepOrder; }
    public com.basketverse.backend.learning.Content getContent() { return content; }
    public Integer getContentVersion() { return contentVersion; }
    public String getTitle() { return title; }
    public int getMinSeconds() { return minSeconds; }

    /** Version jouée : l'épinglée, sinon la dernière. */
    public int effectiveVersion() { return contentVersion != null ? contentVersion : content.getCurrentVersion(); }
}
