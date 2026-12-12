-- Phase 6b — Matchs : résultat, plan de match (stratégies et objectifs collectifs), temps de jeu, vidéo du match,
-- événements de statistiques (F-MAT-01 à 05). Les statistiques ne sont jamais stockées : elles sont calculées
-- à partir des événements (F-MAT-04).

ALTER TABLE game ADD COLUMN our_score INTEGER;
ALTER TABLE game ADD COLUMN their_score INTEGER;
ALTER TABLE game ADD COLUMN plan TEXT;
ALTER TABLE game ADD COLUMN minutes TEXT;
ALTER TABLE game ADD COLUMN video_media_id UUID REFERENCES media (id);

CREATE TABLE game_event (
    id          UUID          PRIMARY KEY,
    game_id     UUID          NOT NULL REFERENCES game (id),
    player_id   UUID          REFERENCES player (id),
    type        VARCHAR(40)   NOT NULL,
    made        BOOLEAN,
    period      INTEGER,
    video_t     DOUBLE PRECISION,
    x           DOUBLE PRECISION,
    y           DOUBLE PRECISION,
    created_by  UUID          REFERENCES app_user (id),
    created_at  TIMESTAMP WITH TIME ZONE NOT NULL,
    deleted_at  TIMESTAMP WITH TIME ZONE
);

CREATE INDEX idx_game_event_game ON game_event (game_id, created_at);
