package com.basketverse.backend.evaluation;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.UUID;

public interface EvaluationRepository extends JpaRepository<Evaluation, UUID> {
    /** Du plus ancien au plus récent. */
    @Query("select e from Evaluation e where e.playerId = :playerId and e.deletedAt is null order by e.date asc, e.createdAt asc")
    List<Evaluation> findForPlayer(UUID playerId);

    @Query("select e from Evaluation e where e.teamId = :teamId and e.deletedAt is null order by e.date asc, e.createdAt asc")
    List<Evaluation> findForTeam(UUID teamId);
}
