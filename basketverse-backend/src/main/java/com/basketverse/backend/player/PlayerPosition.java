package com.basketverse.backend.player;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;

import java.util.Objects;

/** Poste occupé par un joueur ; le code renvoie au profil de sport de l'équipe (F-EFF-02). */
@Embeddable
public class PlayerPosition {

    @Column(name = "position_code", nullable = false, length = 40)
    private String positionCode;

    @Column(name = "main", nullable = false)
    private boolean main;

    protected PlayerPosition() {
    }

    public PlayerPosition(String positionCode, boolean main) {
        this.positionCode = positionCode;
        this.main = main;
    }

    public String getPositionCode() { return positionCode; }
    public boolean isMain() { return main; }

    @Override
    public boolean equals(Object o) {
        return o instanceof PlayerPosition p && Objects.equals(positionCode, p.positionCode);
    }

    @Override
    public int hashCode() {
        return Objects.hash(positionCode);
    }
}
