package com.basketverse.backend.tactic;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.UUID;

public interface TacticUsageRepository extends JpaRepository<TacticUsage, UUID> {
    @Query("select u from TacticUsage u where u.userId = :userId order by u.usedAt desc")
    List<TacticUsage> historyOf(UUID userId);
}
