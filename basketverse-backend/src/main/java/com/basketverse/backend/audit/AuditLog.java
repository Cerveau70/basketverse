package com.basketverse.backend.audit;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "audit_log")
public class AuditLog {

    @Id
    private UUID id;

    @Column(name = "user_id")
    private UUID userId;

    @Column(nullable = false, length = 60)
    private String action;

    @Column(name = "occurred_at", nullable = false)
    private Instant occurredAt;

    @Column(length = 64)
    private String ip;

    @Column(length = 1000)
    private String detail;

    protected AuditLog() {
    }

    public AuditLog(UUID userId, String action, String ip, String detail) {
        this.id = UUID.randomUUID();
        this.userId = userId;
        this.action = action;
        this.ip = ip;
        this.detail = detail == null ? null : detail.substring(0, Math.min(detail.length(), 1000));
        this.occurredAt = Instant.now();
    }

    public UUID getUserId() { return userId; }
    public String getAction() { return action; }
    public String getDetail() { return detail; }
}
