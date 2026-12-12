package com.basketverse.backend.training;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public interface TrainingSessionRepository extends JpaRepository<TrainingSession, UUID> {
    @Query("select s from TrainingSession s where s.team.id = :teamId and s.deletedAt is null and s.date between :from and :to order by s.date, s.startTime")
    List<TrainingSession> findBetween(UUID teamId, LocalDate from, LocalDate to);

    @Query("select s from TrainingSession s where s.team.id = :teamId and s.deletedAt is null and s.date >= :from order by s.date, s.startTime")
    List<TrainingSession> findFrom(UUID teamId, LocalDate from);

    @Query("select count(b) > 0 from SessionBlock b where b.exerciseId = :exerciseId and b.session.deletedAt is null")
    boolean usesExercise(UUID exerciseId);
}
