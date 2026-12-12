-- Phase 6a — Bibliothèque des systèmes de jeu (F-SYS-01 à 05).
-- Les systèmes livrés (team_id NULL) sont importés depuis contracts/sport-profile/libraries/<sport>.json :
-- library_key les identifie d'une version de la bibliothèque à l'autre, library_version permet la mise à jour.

ALTER TABLE tactic_system ADD COLUMN library_key VARCHAR(60);
ALTER TABLE tactic_system ADD COLUMN library_version INTEGER;
CREATE UNIQUE INDEX uq_tactic_library_key ON tactic_system (sport_code, library_key);

-- Favoris par utilisateur (F-SYS-05)
CREATE TABLE tactic_favorite (
    user_id     UUID NOT NULL REFERENCES app_user (id),
    system_id   UUID NOT NULL REFERENCES tactic_system (id),
    created_at  TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (user_id, system_id)
);

-- Historique d'utilisation (F-SYS-05) : consultation et duplication
CREATE TABLE tactic_usage (
    id          UUID PRIMARY KEY,
    user_id     UUID NOT NULL REFERENCES app_user (id),
    system_id   UUID NOT NULL REFERENCES tactic_system (id),
    team_id     UUID REFERENCES team (id),
    action      VARCHAR(10) NOT NULL CHECK (action IN ('VIEW', 'DUPLICATE')),
    used_at     TIMESTAMP WITH TIME ZONE NOT NULL
);
CREATE INDEX idx_tactic_usage_user ON tactic_usage (user_id, used_at);
