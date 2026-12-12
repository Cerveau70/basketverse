package com.basketverse.backend.learning;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface ContentVersionRepository extends JpaRepository<ContentVersion, UUID> {}
