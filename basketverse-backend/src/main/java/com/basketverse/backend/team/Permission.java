package com.basketverse.backend.team;

/** Droits élémentaires sur une équipe. */
public enum Permission {
    TEAM_READ,
    ROSTER_READ,
    ROSTER_WRITE,
    MEMBERS_MANAGE,
    TACTICS_WRITE,
    SESSIONS_WRITE,
    MATCHES_WRITE,
    ROTATIONS_WRITE,
    EVALUATIONS_WRITE,
    PHYSICAL_EVALUATIONS_WRITE,
    UNAVAILABILITY_WRITE,
    /** Import de vidéos et annotations (F-VID-01, F-VID-08) */
    MEDIA_WRITE
}
