package com.basketverse.backend.game;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface GameEventRepository extends JpaRepository<GameEvent, UUID> {

    @Query("select e from GameEvent e where e.gameId = :gameId and e.deletedAt is null order by e.createdAt asc")
    List<GameEvent> findForGame(@Param("gameId") UUID gameId);

    @Query("select e from GameEvent e where e.gameId in :gameIds and e.deletedAt is null order by e.createdAt asc")
    List<GameEvent> findForGames(@Param("gameIds") Collection<UUID> gameIds);
}
