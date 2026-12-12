package com.basketverse.backend.tactic;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.UUID;

public interface TacticSystemRepository extends JpaRepository<TacticSystem, UUID> {

    @Query("select s from TacticSystem s where s.team.id = :teamId and s.deletedAt is null order by s.updatedAt desc")
    List<TacticSystem> findForTeam(UUID teamId);

    @Query("select s from TacticSystem s where s.team is null and s.deletedAt is null and s.sportCode = :sport order by s.category, s.name")
    List<TacticSystem> findLibrary(String sport);

    @Query("select s from TacticSystem s where s.team is null and s.sportCode = :sport and s.libraryKey = :key")
    java.util.Optional<TacticSystem> findLibraryByKey(String sport, String key);
}
