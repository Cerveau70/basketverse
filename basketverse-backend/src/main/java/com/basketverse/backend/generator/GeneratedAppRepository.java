package com.basketverse.backend.generator;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface GeneratedAppRepository extends JpaRepository<GeneratedApp, UUID> {
    List<GeneratedApp> findAllByOrderByCreatedAtDesc();

    Optional<GeneratedApp> findFirstByTeamId(UUID teamId);
}
