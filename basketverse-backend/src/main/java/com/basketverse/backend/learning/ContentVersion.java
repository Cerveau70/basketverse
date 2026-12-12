package com.basketverse.backend.learning;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/** Version figée d'un contenu (F-GEN-06) : corps JSON validé par le service, jamais modifié après création. */
@Entity
@Table(name = "content_version")
public class ContentVersion {

    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "content_id", nullable = false)
    private Content content;

    @Column(nullable = false)
    private int version;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String body;

    @Column(name = "created_by")
    private UUID createdBy;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected ContentVersion() {}

    public ContentVersion(Content content, int version, String body, UUID createdBy, Instant now) {
        this.id = UUID.randomUUID();
        this.content = content;
        this.version = version;
        this.body = body;
        this.createdBy = createdBy;
        this.createdAt = now;
    }

    public int getVersion() { return version; }
    public String getBody() { return body; }
    public Instant getCreatedAt() { return createdAt; }
    public Content getContent() { return content; }
}
