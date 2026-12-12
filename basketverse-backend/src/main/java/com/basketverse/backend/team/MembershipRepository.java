package com.basketverse.backend.team;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface MembershipRepository extends JpaRepository<Membership, UUID> {

    @EntityGraph(attributePaths = {"team", "team.sportProfile"})
    List<Membership> findByUserId(UUID userId);

    Optional<Membership> findByUserIdAndTeamId(UUID userId, UUID teamId);

    boolean existsByPlayerId(UUID playerId);
}
