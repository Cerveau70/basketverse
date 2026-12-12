package com.basketverse.backend.learning;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.UUID;

public interface LearningPathRepository extends JpaRepository<LearningPath, UUID> {
    @Query("select p from LearningPath p where p.team.id = :teamId and p.deletedAt is null order by p.updatedAt desc")
    List<LearningPath> findForTeam(UUID teamId);
}
