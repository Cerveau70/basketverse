-- Phase 6a — Tableau tactique (F-TAC-01 à 08) et socle de la bibliothèque des systèmes (F-SYS, §9).
-- Un système appartient à une équipe ; team_id NULL est réservé aux systèmes livrés de la bibliothèque.
-- Les éléments et tracés d'une étape sont stockés en JSON, validés par le serveur avant écriture.

CREATE TABLE tactic_system (
    id             UUID         PRIMARY KEY,
    team_id        UUID         REFERENCES team (id),
    sport_code     VARCHAR(32)  NOT NULL,
    name           VARCHAR(120) NOT NULL,
    category       VARCHAR(10)  NOT NULL CHECK (category IN ('OFFENSE', 'DEFENSE')),
    family         VARCHAR(60),
    court_mode     VARCHAR(5)   NOT NULL CHECK (court_mode IN ('FULL', 'HALF')),
    objective      VARCHAR(1000),
    usage_notes    VARCHAR(1000),
    advantages     VARCHAR(2000),
    disadvantages  VARCHAR(2000),
    vigilance      VARCHAR(2000),
    source_id      UUID         REFERENCES tactic_system (id),
    created_by     UUID         REFERENCES app_user (id),
    created_at     TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at     TIMESTAMP WITH TIME ZONE NOT NULL,
    version        INTEGER      NOT NULL DEFAULT 0,
    deleted_at     TIMESTAMP WITH TIME ZONE
);

CREATE INDEX idx_tactic_system_team ON tactic_system (team_id, updated_at);

CREATE TABLE tactic_step (
    id           UUID         PRIMARY KEY,
    system_id    UUID         NOT NULL REFERENCES tactic_system (id) ON DELETE CASCADE,
    step_order   INTEGER      NOT NULL CHECK (step_order >= 0),
    label        VARCHAR(80),
    note         VARCHAR(500),
    duration_ms  INTEGER      NOT NULL CHECK (duration_ms BETWEEN 300 AND 20000),
    elements     TEXT         NOT NULL,
    drawings     TEXT         NOT NULL,
    CONSTRAINT uq_tactic_step_order UNIQUE (system_id, step_order)
);
