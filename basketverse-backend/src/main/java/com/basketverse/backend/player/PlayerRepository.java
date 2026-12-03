package com.basketverse.backend.player;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PlayerRepository extends JpaRepository<Player, UUID> {

    List<Player> findByTeamIdAndDeletedAtIsNullOrderByJerseyNumberAsc(UUID teamId);

    Optional<Player> findByIdAndDeletedAtIsNull(UUID id);
}
