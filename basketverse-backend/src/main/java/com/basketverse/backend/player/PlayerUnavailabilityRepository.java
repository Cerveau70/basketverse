package com.basketverse.backend.player;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public interface PlayerUnavailabilityRepository extends JpaRepository<PlayerUnavailability, UUID> {

    List<PlayerUnavailability> findByPlayerIdOrderByStartDateDesc(UUID playerId);

    /** Indisponibilités actives à une date pour toute une équipe (une seule requête pour l'effectif). */
    @Query("""
            select u from PlayerUnavailability u
            where u.player.team.id = :teamId and u.player.deletedAt is null
              and u.startDate <= :day and (u.endDate is null or u.endDate >= :day)
            order by u.startDate desc""")
    List<PlayerUnavailability> findActiveForTeam(@Param("teamId") UUID teamId, @Param("day") LocalDate day);
}
