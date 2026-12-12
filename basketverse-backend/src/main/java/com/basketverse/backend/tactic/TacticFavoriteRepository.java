package com.basketverse.backend.tactic;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.UUID;

public interface TacticFavoriteRepository extends JpaRepository<TacticFavorite, TacticFavorite.Key> {
    @Query("select f.id.systemId from TacticFavorite f where f.id.userId = :userId")
    List<UUID> systemIdsOf(UUID userId);
}
