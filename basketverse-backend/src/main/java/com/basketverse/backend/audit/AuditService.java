package com.basketverse.backend.audit;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

/** Journal des actions sensibles (§10). Écrit dans sa propre transaction : un échec métier ne l'efface pas. */
@Service
public class AuditService {

    private final AuditLogRepository repository;

    public AuditService(AuditLogRepository repository) {
        this.repository = repository;
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void record(UUID userId, String action, String ip, String detail) {
        repository.save(new AuditLog(userId, action, ip, detail));
    }
}
