-- Phase 6b — Matchs (base F-MAT-01) et rotations (F-ROT-01 à 05).
-- Un plan de rotation par match : contraintes du coach, cinq prévu et cinq effectif minute par minute (document JSON
-- validé par le serveur). Le format (périodes, durée, taille du cinq) vient du profil de sport.

CREATE TABLE opponent (
    id          UUID          PRIMARY KEY,
    team_id     UUID          NOT NULL REFERENCES team (id),
    name        VARCHAR(120)  NOT NULL,
    city        VARCHAR(120),
    notes       VARCHAR(2000),
    created_at  TIMESTAMP WITH TIME ZONE NOT NULL,
    deleted_at  TIMESTAMP WITH TIME ZONE
);

CREATE INDEX idx_opponent_team ON opponent (team_id, name);

CREATE TABLE game (
    id           UUID          PRIMARY KEY,
    team_id      UUID          NOT NULL REFERENCES team (id),
    opponent_id  UUID          NOT NULL REFERENCES opponent (id),
    game_date    DATE          NOT NULL,
    start_time   TIME,
    place        VARCHAR(120),
    home         BOOLEAN       NOT NULL,
    competition  VARCHAR(120),
    notes        VARCHAR(2000),
    created_by   UUID          REFERENCES app_user (id),
    created_at   TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at   TIMESTAMP WITH TIME ZONE NOT NULL,
    version      INTEGER       NOT NULL DEFAULT 0,
    deleted_at   TIMESTAMP WITH TIME ZONE
);

CREATE INDEX idx_game_team_date ON game (team_id, game_date);

CREATE TABLE rotation_plan (
    game_id     UUID          PRIMARY KEY REFERENCES game (id),
    data        TEXT          NOT NULL,
    updated_by  UUID          REFERENCES app_user (id),
    updated_at  TIMESTAMP WITH TIME ZONE NOT NULL,
    version     INTEGER       NOT NULL DEFAULT 0
);
