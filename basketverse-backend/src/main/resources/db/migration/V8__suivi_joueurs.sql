-- Phase 6b — Suivi et amélioration des joueurs (F-SUI-01 à 05, §9 evaluation / evaluation_score / objective).
-- Les compétences et l'échelle de notation viennent du profil de sport de l'équipe ; le serveur valide chaque note.

CREATE TABLE evaluation (
    id            UUID          PRIMARY KEY,
    player_id     UUID          NOT NULL REFERENCES player (id),
    team_id       UUID          NOT NULL REFERENCES team (id),
    eval_date     DATE          NOT NULL,
    evaluator_id  UUID          REFERENCES app_user (id),
    notes         VARCHAR(2000),
    created_at    TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at    TIMESTAMP WITH TIME ZONE NOT NULL,
    version       INTEGER       NOT NULL DEFAULT 0,
    deleted_at    TIMESTAMP WITH TIME ZONE
);
CREATE INDEX idx_evaluation_player ON evaluation (player_id, eval_date);

CREATE TABLE evaluation_score (
    evaluation_id  UUID         NOT NULL REFERENCES evaluation (id) ON DELETE CASCADE,
    skill_code     VARCHAR(40)  NOT NULL,
    score          INTEGER      NOT NULL,
    PRIMARY KEY (evaluation_id, skill_code)
);

CREATE TABLE player_objective (
    id            UUID          PRIMARY KEY,
    player_id     UUID          NOT NULL REFERENCES player (id),
    team_id       UUID          NOT NULL REFERENCES team (id),
    title         VARCHAR(160)  NOT NULL,
    description   VARCHAR(1000),
    skill_code    VARCHAR(40),
    target_value  INTEGER,
    due_date      DATE,
    status        VARCHAR(10)   NOT NULL CHECK (status IN ('OPEN', 'DONE', 'ABANDONED')),
    created_by    UUID          REFERENCES app_user (id),
    created_at    TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at    TIMESTAMP WITH TIME ZONE NOT NULL,
    completed_at  TIMESTAMP WITH TIME ZONE,
    version       INTEGER       NOT NULL DEFAULT 0,
    deleted_at    TIMESTAMP WITH TIME ZONE
);
CREATE INDEX idx_objective_player ON player_objective (player_id);
