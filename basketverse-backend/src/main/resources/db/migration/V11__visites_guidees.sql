-- Phase 7 — Visites guidées par rôle (F-IMM-03) : visites déjà vues (terminées ou passées) par utilisateur.
-- La clé porte la version de la visite (ex. « HEAD_COACH-1 ») : une visite enrichie est proposée à nouveau.
CREATE TABLE user_tour (
    user_id       UUID         NOT NULL REFERENCES app_user (id),
    tour_key      VARCHAR(64)  NOT NULL,
    outcome       VARCHAR(16)  NOT NULL,
    completed_at  TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (user_id, tour_key)
);
