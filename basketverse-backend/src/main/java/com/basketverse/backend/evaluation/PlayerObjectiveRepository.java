package com.basketverse.backend.evaluation;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.UUID;

public interface PlayerObjectiveRepository extends JpaRepository<PlayerObjective, UUID> {
    @Query("select o from PlayerObjective o where o.playerId = :playerId and o.deletedAt is null order by o.status, o.dueDate asc nulls last, o.createdAt")
    List<PlayerObjective> findForPlayer(UUID playerId);

    @Query("select o from PlayerObjective o where o.teamId = :teamId and o.deletedAt is null")
    List<PlayerObjective> findForTeam(UUID teamId);
}
