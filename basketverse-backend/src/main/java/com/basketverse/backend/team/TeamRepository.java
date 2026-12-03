package com.basketverse.backend.team;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface TeamRepository extends JpaRepository<Team, UUID> {

    @EntityGraph(attributePaths = {"sportProfile"})
    List<Team> findByDeletedAtIsNullOrderByNameAsc();
}
