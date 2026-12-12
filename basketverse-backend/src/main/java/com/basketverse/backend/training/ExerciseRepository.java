package com.basketverse.backend.training;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.UUID;

public interface ExerciseRepository extends JpaRepository<Exercise, UUID> {
    @Query("select e from Exercise e where e.team.id = :teamId and e.deletedAt is null order by e.name")
    List<Exercise> findForTeam(UUID teamId);
}
