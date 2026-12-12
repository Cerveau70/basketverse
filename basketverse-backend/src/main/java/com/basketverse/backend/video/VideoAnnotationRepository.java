package com.basketverse.backend.video;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.UUID;

public interface VideoAnnotationRepository extends JpaRepository<VideoAnnotation, UUID> {

    @Query("select a from VideoAnnotation a where a.media.id = :mediaId and a.deletedAt is null order by a.updatedAt desc")
    List<VideoAnnotation> findForMedia(UUID mediaId);

    @Query("select a.media.id, count(a) from VideoAnnotation a where a.media.team.id = :teamId and a.deletedAt is null group by a.media.id")
    List<Object[]> countByMediaForTeam(UUID teamId);
}
