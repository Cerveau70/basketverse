package com.basketverse.backend.sport;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface SportProfileRepository extends JpaRepository<SportProfile, UUID> {

    boolean existsByCodeAndVersion(String code, int version);

    Optional<SportProfile> findFirstByCodeOrderByVersionDesc(String code);

    List<SportProfile> findAllByOrderByCodeAscVersionDesc();
}
