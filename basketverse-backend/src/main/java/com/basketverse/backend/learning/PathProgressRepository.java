package com.basketverse.backend.learning;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PathProgressRepository extends JpaRepository<PathProgress, UUID> {
    List<PathProgress> findByPathId(UUID pathId);

    List<PathProgress> findByPathIdAndPlayerId(UUID pathId, UUID playerId);

    Optional<PathProgress> findByStepIdAndPlayerId(UUID stepId, UUID playerId);
}
