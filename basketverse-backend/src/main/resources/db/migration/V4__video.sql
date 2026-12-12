-- Phase 6a — Module vidéo (F-VID-01 à 08) : médias stockés hors base, annotations et surimpressions (§9).

CREATE TABLE media (
    id                 UUID         PRIMARY KEY,
    team_id            UUID         NOT NULL REFERENCES team (id),
    kind               VARCHAR(10)  NOT NULL CHECK (kind IN ('VIDEO', 'AUDIO', 'IMAGE', 'DOC')),
    title              VARCHAR(160) NOT NULL,
    original_name      VARCHAR(255),
    stored_path        VARCHAR(500) NOT NULL,
    content_type       VARCHAR(60)  NOT NULL,
    size_bytes         BIGINT       NOT NULL CHECK (size_bytes > 0),
    duration_ms        BIGINT,
    width              INTEGER,
    height             INTEGER,
    fps                DOUBLE PRECISION,
    consent_confirmed  BOOLEAN      NOT NULL,
    owner_id           UUID         REFERENCES app_user (id),
    created_at         TIMESTAMP WITH TIME ZONE NOT NULL,
    deleted_at         TIMESTAMP WITH TIME ZONE
);

CREATE INDEX idx_media_team ON media (team_id, created_at);

CREATE TABLE video_annotation (
    id             UUID         PRIMARY KEY,
    media_id       UUID         NOT NULL REFERENCES media (id),
    author_id      UUID         REFERENCES app_user (id),
    title          VARCHAR(120) NOT NULL,
    interpolation  VARCHAR(10)  NOT NULL CHECK (interpolation IN ('smooth', 'linear')),
    markers        TEXT         NOT NULL,
    created_at     TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at     TIMESTAMP WITH TIME ZONE NOT NULL,
    version        INTEGER      NOT NULL DEFAULT 0,
    deleted_at     TIMESTAMP WITH TIME ZONE
);

CREATE INDEX idx_video_annotation_media ON video_annotation (media_id);

CREATE TABLE overlay (
    id             UUID         PRIMARY KEY,
    annotation_id  UUID         NOT NULL REFERENCES video_annotation (id) ON DELETE CASCADE,
    overlay_order  INTEGER      NOT NULL,
    type           VARCHAR(10)  NOT NULL CHECK (type IN ('point', 'curve')),
    color          VARCHAR(7)   NOT NULL,
    size           DOUBLE PRECISION NOT NULL,
    label          VARCHAR(40),
    style          VARCHAR(10),
    kind           VARCHAR(10),
    reveal         VARCHAR(12),
    keyframes      TEXT         NOT NULL
);
