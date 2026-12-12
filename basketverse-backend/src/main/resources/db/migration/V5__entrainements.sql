-- Phase 6a — Entraînements (F-ENT-01 à 04) : exercices, séances par phases, programmes, assignations (§9).
-- Les phases, compétences et matériels sont des codes du profil de sport, vérifiés par le serveur.

CREATE TABLE exercise (
    id                UUID          PRIMARY KEY,
    team_id           UUID          NOT NULL REFERENCES team (id),
    name              VARCHAR(120)  NOT NULL,
    description       VARCHAR(2000),
    objective         VARCHAR(1000),
    duration_min      INTEGER       NOT NULL CHECK (duration_min BETWEEN 1 AND 240),
    players_min       INTEGER       CHECK (players_min BETWEEN 1 AND 60),
    players_max       INTEGER       CHECK (players_max BETWEEN 1 AND 60),
    difficulty        INTEGER       NOT NULL CHECK (difficulty BETWEEN 1 AND 5),
    instructions      VARCHAR(2000),
    success_criteria  VARCHAR(1000),
    tactic_system_id  UUID          REFERENCES tactic_system (id),
    media_id          UUID          REFERENCES media (id),
    created_by        UUID          REFERENCES app_user (id),
    created_at        TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at        TIMESTAMP WITH TIME ZONE NOT NULL,
    deleted_at        TIMESTAMP WITH TIME ZONE,
    CHECK (players_max IS NULL OR players_min IS NULL OR players_max >= players_min)
);

CREATE INDEX idx_exercise_team ON exercise (team_id, name);

CREATE TABLE exercise_skill (
    exercise_id  UUID        NOT NULL REFERENCES exercise (id) ON DELETE CASCADE,
    skill_code   VARCHAR(40) NOT NULL,
    PRIMARY KEY (exercise_id, skill_code)
);

CREATE TABLE exercise_equipment (
    exercise_id     UUID        NOT NULL REFERENCES exercise (id) ON DELETE CASCADE,
    equipment_code  VARCHAR(40) NOT NULL,
    PRIMARY KEY (exercise_id, equipment_code)
);

CREATE TABLE training_program (
    id          UUID          PRIMARY KEY,
    team_id     UUID          NOT NULL REFERENCES team (id),
    name        VARCHAR(120)  NOT NULL,
    week_start  DATE          NOT NULL,
    goals       VARCHAR(1000),
    created_at  TIMESTAMP WITH TIME ZONE NOT NULL,
    deleted_at  TIMESTAMP WITH TIME ZONE
);

CREATE INDEX idx_training_program_team ON training_program (team_id, week_start);

CREATE TABLE training_session (
    id           UUID          PRIMARY KEY,
    team_id      UUID          NOT NULL REFERENCES team (id),
    program_id   UUID          REFERENCES training_program (id),
    session_date DATE          NOT NULL,
    start_time   TIME,
    title        VARCHAR(120)  NOT NULL,
    place        VARCHAR(120),
    notes        VARCHAR(1000),
    created_by   UUID          REFERENCES app_user (id),
    created_at   TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at   TIMESTAMP WITH TIME ZONE NOT NULL,
    version      INTEGER       NOT NULL DEFAULT 0,
    deleted_at   TIMESTAMP WITH TIME ZONE
);

CREATE INDEX idx_training_session_team_date ON training_session (team_id, session_date);

CREATE TABLE session_block (
    id            UUID          PRIMARY KEY,
    session_id    UUID          NOT NULL REFERENCES training_session (id) ON DELETE CASCADE,
    block_order   INTEGER       NOT NULL,
    phase_code    VARCHAR(40)   NOT NULL,
    exercise_id   UUID          REFERENCES exercise (id),
    title         VARCHAR(120),
    duration_min  INTEGER       NOT NULL CHECK (duration_min BETWEEN 1 AND 240),
    notes         VARCHAR(500)
);

CREATE TABLE exercise_assignment (
    id               UUID          PRIMARY KEY,
    exercise_id      UUID          NOT NULL REFERENCES exercise (id),
    player_id        UUID          NOT NULL REFERENCES player (id),
    assigned_by      UUID          REFERENCES app_user (id),
    assigned_at      TIMESTAMP WITH TIME ZONE NOT NULL,
    due_date         DATE,
    note             VARCHAR(500),
    status           VARCHAR(10)   NOT NULL CHECK (status IN ('ASSIGNED', 'DONE')),
    completed_at     TIMESTAMP WITH TIME ZONE,
    player_feedback  VARCHAR(500),
    deleted_at       TIMESTAMP WITH TIME ZONE
);

CREATE INDEX idx_assignment_player ON exercise_assignment (player_id, status);
