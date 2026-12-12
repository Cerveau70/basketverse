-- Phase 6a — module Effectif (F-EFF-01 à F-EFF-04)

-- Fiche joueur : objectifs et photo (fichier stocké hors base, §7.1 couche 3)
ALTER TABLE player ADD COLUMN objectives TEXT;
ALTER TABLE player ADD COLUMN photo_path VARCHAR(300);
ALTER TABLE player ADD COLUMN photo_type VARCHAR(40);

-- Absences et indisponibilités : motif, dates, retour prévu (F-EFF-04).
-- Une indisponibilité est active si start_date <= aujourd'hui et (end_date est vide ou >= aujourd'hui) ;
-- le joueur est alors indisponible pour l'effectif, le tableau de bord et les rotations.
CREATE TABLE player_unavailability (
    id               UUID          PRIMARY KEY,
    player_id        UUID          NOT NULL REFERENCES player (id),
    reason           VARCHAR(20)   NOT NULL CHECK (reason IN ('INJURY', 'ILLNESS', 'SUSPENSION', 'PERSONAL', 'SELECTION', 'OTHER')),
    note             VARCHAR(500),
    start_date       DATE          NOT NULL,
    end_date         DATE,
    expected_return  DATE,
    created_at       TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT ck_unavailability_dates CHECK (end_date IS NULL OR end_date >= start_date)
);
CREATE INDEX ix_unavailability_player ON player_unavailability (player_id);

-- Historique de la fiche (F-EFF-01) : changements de statut, de postes, indisponibilités, photo
CREATE TABLE player_history (
    id           UUID          PRIMARY KEY,
    player_id    UUID          NOT NULL REFERENCES player (id),
    user_id      UUID,
    occurred_at  TIMESTAMP WITH TIME ZONE NOT NULL,
    kind         VARCHAR(30)   NOT NULL,
    summary      VARCHAR(500)  NOT NULL
);
CREATE INDEX ix_history_player ON player_history (player_id, occurred_at);
