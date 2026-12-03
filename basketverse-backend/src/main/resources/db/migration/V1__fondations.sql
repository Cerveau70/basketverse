-- Phase 1 — Fondations : comptes, équipes, rôles par équipe, effectif, profils de sport, sécurité.
-- SQL portable PostgreSQL / H2 (mode PostgreSQL). Identifiants UUID générés par l'application.

CREATE TABLE sport_profile (
    id          UUID         PRIMARY KEY,
    code        VARCHAR(32)  NOT NULL,
    version     INTEGER      NOT NULL CHECK (version >= 1),
    name        VARCHAR(60)  NOT NULL,
    config      TEXT         NOT NULL,          -- profil JSON complet (contracts/sport-profile)
    created_at  TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT uq_sport_profile_code_version UNIQUE (code, version)
);

CREATE TABLE app_user (
    id              UUID          PRIMARY KEY,
    email           VARCHAR(254)  NOT NULL,
    password_hash   VARCHAR(100)  NOT NULL,
    display_name    VARCHAR(120)  NOT NULL,
    status          VARCHAR(20)   NOT NULL CHECK (status IN ('ACTIVE', 'DISABLED')),
    platform_admin  BOOLEAN       NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT uq_app_user_email UNIQUE (email)
);

CREATE TABLE team (
    id                UUID          PRIMARY KEY,
    name              VARCHAR(120)  NOT NULL,
    category          VARCHAR(60),
    season            VARCHAR(20),
    sport_profile_id  UUID          NOT NULL REFERENCES sport_profile (id),
    created_at        TIMESTAMP WITH TIME ZONE NOT NULL,
    deleted_at        TIMESTAMP WITH TIME ZONE
);

CREATE TABLE player (
    id             UUID          PRIMARY KEY,
    team_id        UUID          NOT NULL REFERENCES team (id),
    first_name     VARCHAR(80)   NOT NULL,
    last_name      VARCHAR(80)   NOT NULL,
    photo_url      VARCHAR(500),
    jersey_number  INTEGER       CHECK (jersey_number BETWEEN 0 AND 99),
    height_cm      INTEGER       CHECK (height_cm BETWEEN 100 AND 260),
    dominant_hand  VARCHAR(10)   CHECK (dominant_hand IN ('LEFT', 'RIGHT', 'BOTH')),
    status         VARCHAR(20)   NOT NULL CHECK (status IN ('STARTER', 'SUBSTITUTE', 'UNAVAILABLE')),
    joined_on      DATE,
    strengths      TEXT,
    weaknesses     TEXT,
    created_at     TIMESTAMP WITH TIME ZONE NOT NULL,
    deleted_at     TIMESTAMP WITH TIME ZONE          -- suppression logique (§9)
);
CREATE INDEX ix_player_team ON player (team_id);

-- Postes multiples ; position_code renvoie à un poste du profil de sport de l'équipe
CREATE TABLE player_position (
    player_id      UUID         NOT NULL REFERENCES player (id),
    position_code  VARCHAR(40)  NOT NULL,
    main           BOOLEAN      NOT NULL,
    PRIMARY KEY (player_id, position_code)
);

-- Rôle par équipe (§4) ; un compte joueur est relié à sa fiche par player_id
CREATE TABLE membership (
    id         UUID         PRIMARY KEY,
    user_id    UUID         NOT NULL REFERENCES app_user (id),
    team_id    UUID         NOT NULL REFERENCES team (id),
    role       VARCHAR(30)  NOT NULL CHECK (role IN ('HEAD_COACH', 'ASSISTANT_COACH', 'PHYSICAL_TRAINER', 'PLAYER')),
    player_id  UUID         REFERENCES player (id),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT uq_membership_user_team UNIQUE (user_id, team_id),
    CONSTRAINT ck_membership_player CHECK ((role = 'PLAYER') = (player_id IS NOT NULL))
);
CREATE INDEX ix_membership_team ON membership (team_id);

-- Jetons de rafraîchissement : seule l'empreinte SHA-256 est stockée ; rotation par famille
CREATE TABLE refresh_token (
    id           UUID         PRIMARY KEY,
    user_id      UUID         NOT NULL REFERENCES app_user (id),
    family_id    UUID         NOT NULL,
    token_hash   VARCHAR(64)  NOT NULL,
    expires_at   TIMESTAMP WITH TIME ZONE NOT NULL,
    created_at   TIMESTAMP WITH TIME ZONE NOT NULL,
    revoked_at   TIMESTAMP WITH TIME ZONE,
    CONSTRAINT uq_refresh_token_hash UNIQUE (token_hash)
);
CREATE INDEX ix_refresh_token_family ON refresh_token (family_id);

CREATE TABLE audit_log (
    id           UUID          PRIMARY KEY,
    user_id      UUID,
    action       VARCHAR(60)   NOT NULL,
    occurred_at  TIMESTAMP WITH TIME ZONE NOT NULL,
    ip           VARCHAR(64),
    detail       VARCHAR(1000)
);
CREATE INDEX ix_audit_log_occurred ON audit_log (occurred_at);
