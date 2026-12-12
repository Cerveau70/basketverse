package com.basketverse.backend.rotation;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface RotationPlanRepository extends JpaRepository<RotationPlan, UUID> {}
