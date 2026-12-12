package com.basketverse.backend.video;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.UUID;

public interface MediaRepository extends JpaRepository<Media, UUID> {

    @Query("select m from Media m where m.team.id = :teamId and m.kind = :kind and m.deletedAt is null order by m.createdAt desc")
    List<Media> findForTeam(UUID teamId, Media.Kind kind);

    /** Volume occupé par l'équipe (quota, §17). */
    @Query("select coalesce(sum(m.sizeBytes), 0) from Media m where m.team.id = :teamId and m.deletedAt is null")
    long usedBytes(UUID teamId);
}
