package com.basketverse.backend.learning;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ContentRepository extends JpaRepository<Content, UUID> {
    @Query("select c from Content c where c.team.id = :teamId and c.deletedAt is null order by c.kind, c.title")
    List<Content> findForTeam(UUID teamId);

    @Query("select v from ContentVersion v where v.content.id = :contentId and v.version = :version")
    Optional<ContentVersion> version(UUID contentId, int version);

    @Query("select v from ContentVersion v where v.content.id = :contentId order by v.version desc")
    List<ContentVersion> versions(UUID contentId);

    @Query("select count(s) > 0 from PathStep s where s.content.id = :contentId and s.path.deletedAt is null")
    boolean used(UUID contentId);
}
