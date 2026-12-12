-- Phase 7 (avancée) — Énoncé du projet n° 2 : boîte à outils générique.
--  * F-VID-09 : piste sonore de commentaire et sous-titres pédagogiques d'une annotation vidéo ;
--  * F-GEN-03, 06, 07 : contenus réutilisables et versionnés, parcours d'auto-entraînement multimédia, progression ;
--  * F-GEN-04, 05 : applications générées à partir d'un profil de sport.

ALTER TABLE video_annotation ADD COLUMN commentary_media_id UUID REFERENCES media (id);
ALTER TABLE video_annotation ADD COLUMN commentary_offset DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE video_annotation ADD COLUMN captions TEXT NOT NULL DEFAULT '[]';

CREATE TABLE content (
    id               UUID          PRIMARY KEY,
    team_id          UUID          NOT NULL REFERENCES team (id),
    kind             VARCHAR(10)   NOT NULL CHECK (kind IN ('TEXT', 'VIDEO', 'AUDIO', 'IMAGE', 'QUIZ', 'EXERCISE', 'SCHEMA')),
    title            VARCHAR(120)  NOT NULL,
    current_version  INTEGER       NOT NULL,
    created_by       UUID          REFERENCES app_user (id),
    created_at       TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at       TIMESTAMP WITH TIME ZONE NOT NULL,
    deleted_at       TIMESTAMP WITH TIME ZONE
);

CREATE INDEX idx_content_team ON content (team_id, kind);

CREATE TABLE content_version (
    id          UUID          PRIMARY KEY,
    content_id  UUID          NOT NULL REFERENCES content (id) ON DELETE CASCADE,
    version     INTEGER       NOT NULL CHECK (version >= 1),
    body        TEXT          NOT NULL,
    created_by  UUID          REFERENCES app_user (id),
    created_at  TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT uq_content_version UNIQUE (content_id, version)
);

CREATE TABLE learning_path (
    id           UUID          PRIMARY KEY,
    team_id      UUID          NOT NULL REFERENCES team (id),
    title        VARCHAR(120)  NOT NULL,
    description  VARCHAR(2000),
    objective    VARCHAR(1000),
    published    BOOLEAN       NOT NULL DEFAULT FALSE,
    created_by   UUID          REFERENCES app_user (id),
    created_at   TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at   TIMESTAMP WITH TIME ZONE NOT NULL,
    version      INTEGER       NOT NULL DEFAULT 0,
    deleted_at   TIMESTAMP WITH TIME ZONE
);

CREATE INDEX idx_learning_path_team ON learning_path (team_id);

CREATE TABLE path_step (
    id               UUID          PRIMARY KEY,
    path_id          UUID          NOT NULL REFERENCES learning_path (id) ON DELETE CASCADE,
    step_order       INTEGER       NOT NULL,
    content_id       UUID          NOT NULL REFERENCES content (id),
    -- Version épinglée du contenu ; NULL : toujours la dernière version (F-GEN-06)
    content_version  INTEGER,
    title            VARCHAR(120),
    min_seconds      INTEGER       NOT NULL DEFAULT 0 CHECK (min_seconds BETWEEN 0 AND 7200)
);

CREATE TABLE path_progress (
    id              UUID          PRIMARY KEY,
    path_id         UUID          NOT NULL REFERENCES learning_path (id) ON DELETE CASCADE,
    step_id         UUID          NOT NULL,
    player_id       UUID          NOT NULL REFERENCES player (id),
    status          VARCHAR(12)   NOT NULL CHECK (status IN ('IN_PROGRESS', 'DONE')),
    seconds_spent   INTEGER       NOT NULL DEFAULT 0,
    quiz_score      INTEGER,
    quiz_total      INTEGER,
    attempts        INTEGER       NOT NULL DEFAULT 0,
    updated_at      TIMESTAMP WITH TIME ZONE NOT NULL,
    completed_at    TIMESTAMP WITH TIME ZONE,
    CONSTRAINT uq_path_progress UNIQUE (step_id, player_id)
);

CREATE TABLE generated_app (
    id             UUID          PRIMARY KEY,
    name           VARCHAR(80)   NOT NULL,
    sport_code     VARCHAR(32)   NOT NULL,
    sport_version  INTEGER       NOT NULL,
    team_id        UUID          NOT NULL REFERENCES team (id),
    config         TEXT          NOT NULL,
    created_by     UUID          REFERENCES app_user (id),
    created_at     TIMESTAMP WITH TIME ZONE NOT NULL
);
