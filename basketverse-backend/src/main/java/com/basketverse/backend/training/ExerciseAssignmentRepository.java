package com.basketverse.backend.training;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.UUID;

public interface ExerciseAssignmentRepository extends JpaRepository<ExerciseAssignment, UUID> {
    @Query("select a from ExerciseAssignment a where a.exercise.team.id = :teamId and a.deletedAt is null order by a.status, a.dueDate, a.assignedAt desc")
    List<ExerciseAssignment> findForTeam(UUID teamId);

    @Query("select a from ExerciseAssignment a where a.playerId = :playerId and a.deletedAt is null order by a.status, a.dueDate, a.assignedAt desc")
    List<ExerciseAssignment> findForPlayer(UUID playerId);
}
