package com.basketverse.backend.game;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface GameRepository extends JpaRepository<Game, UUID> {

    @Query("select g from Game g join fetch g.opponent where g.team.id = :teamId and g.deletedAt is null order by g.date asc, g.startTime asc")
    List<Game> findForTeam(@Param("teamId") UUID teamId);

    @Query("""
            select g from Game g join fetch g.opponent
            where g.team.id = :teamId and g.deletedAt is null and g.date >= :from
            order by g.date asc, g.startTime asc""")
    List<Game> findUpcoming(@Param("teamId") UUID teamId, @Param("from") LocalDate from);

    Optional<Game> findByIdAndDeletedAtIsNull(UUID id);
}
