package com.basketverse.backend.training;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.UUID;

public interface TrainingProgramRepository extends JpaRepository<TrainingProgram, UUID> {
    @Query("select p from TrainingProgram p where p.team.id = :teamId and p.deletedAt is null order by p.weekStart desc")
    List<TrainingProgram> findForTeam(UUID teamId);
}
