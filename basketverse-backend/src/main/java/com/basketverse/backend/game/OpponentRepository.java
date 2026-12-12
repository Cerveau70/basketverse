package com.basketverse.backend.game;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface OpponentRepository extends JpaRepository<Opponent, UUID> {

    List<Opponent> findByTeamIdAndDeletedAtIsNullOrderByNameAsc(UUID teamId);

    @Query("select o from Opponent o where o.team.id = :teamId and o.deletedAt is null and lower(o.name) = lower(:name)")
    Optional<Opponent> findByName(@Param("teamId") UUID teamId, @Param("name") String name);
}
