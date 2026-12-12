package com.basketverse.backend.tactic;

import com.fasterxml.jackson.annotation.JsonInclude;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.util.List;

/**
 * Contenu d'une étape du tableau tactique (F-TAC-02, F-TAC-03, F-TAC-05) : positions des éléments et tracés.
 * Coordonnées normalisées 0–1 sur le terrain complet (x dans la longueur, y dans la largeur), comme
 * les surimpressions vidéo (décision D2) : le même moteur d'animation lit les deux (F-TAC-07).
 * Schéma partagé : {@code TacticStep} dans contracts/openapi/openapi.yaml.
 */
public final class TacticScene {

    private TacticScene() {}

    public static final String ID = "^[A-Za-z0-9_-]{1,40}$";
    public static final String COLOR = "^#[0-9a-fA-F]{6}$";

    public enum ElementType { PLAYER, OPPONENT, BALL, CONE, ZONE_POSITION, ZONE_SHOT, ZONE_SCREEN;

        boolean isZone() { return this == ZONE_POSITION || this == ZONE_SHOT || this == ZONE_SCREEN; }

        boolean canHoldBall() { return this == PLAYER || this == OPPONENT; }
    }

    /** MOVE déplacement, PASS passe, DRIBBLE dribble, RUN ligne de course, SCREEN écran, TEXT annotation. */
    public enum DrawingType { MOVE, PASS, DRIBBLE, RUN, SCREEN, TEXT }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Element(
            @NotNull @Pattern(regexp = ID) String id,
            @NotNull ElementType type,
            @NotNull @DecimalMin("0") @DecimalMax("1") Double x,
            @NotNull @DecimalMin("0") @DecimalMax("1") Double y,
            @Size(max = 4) String label,
            @Pattern(regexp = COLOR) String color,
            /* Largeur et hauteur des zones, en fraction du terrain. */
            @DecimalMin("0.01") @DecimalMax("1") Double w,
            @DecimalMin("0.01") @DecimalMax("1") Double h,
            /* Ballon : élément qui le porte. */
            @Pattern(regexp = ID) String holderId) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Drawing(
            @NotNull @Pattern(regexp = ID) String id,
            @NotNull DrawingType type,
            /* x0, y0, x1, y1, … ; une annotation n'a qu'un point d'ancrage. */
            @NotNull @Size(min = 2, max = 256) List<@NotNull @DecimalMin("0") @DecimalMax("1") Double> points,
            /* Élément qui suit ce tracé pendant l'animation. */
            @Pattern(regexp = ID) String elementId,
            @Pattern(regexp = COLOR) String color,
            @Size(max = 200) String text) {}

    public record Step(
            @Size(max = 80) String label,
            @Size(max = 500) String note,
            @NotNull @Min(300) @Max(20000) Integer durationMs,
            @NotNull @Size(max = 60) List<@Valid @NotNull Element> elements,
            @NotNull @Size(max = 80) List<@Valid @NotNull Drawing> drawings) {}

    /** Bornes métier vérifiées en plus de la validation de forme. */
    public static final int MAX_STEPS = 30;

    /** Cohérence interne d'une étape ; renvoie un message d'erreur en français, ou null. */
    static String check(Step s, int index) {
        String where = "Étape " + (index + 1) + " : ";
        java.util.Map<String, ElementType> ids = new java.util.HashMap<>();
        for (Element e : s.elements()) {
            if (ids.put(e.id(), e.type()) != null) return where + "identifiant d'élément en double (" + e.id() + ")";
            if (e.type().isZone() && (e.w() == null || e.h() == null)) return where + "une zone doit avoir une largeur et une hauteur";
        }
        for (Element e : s.elements()) {
            if (e.holderId() == null) continue;
            if (e.type() != ElementType.BALL) return where + "seul le ballon peut être porté";
            ElementType holder = ids.get(e.holderId());
            if (holder == null || !holder.canHoldBall()) return where + "le porteur du ballon doit être un joueur présent sur l'étape";
        }
        java.util.Set<String> drawingIds = new java.util.HashSet<>();
        for (Drawing d : s.drawings()) {
            if (!drawingIds.add(d.id())) return where + "identifiant de tracé en double (" + d.id() + ")";
            if (d.points().size() % 2 != 0) return where + "les points d'un tracé vont par paires (x, y)";
            if (d.type() == DrawingType.TEXT) {
                if (d.text() == null || d.text().isBlank()) return where + "une annotation doit contenir du texte";
            } else if (d.points().size() < 4) {
                return where + "un tracé doit avoir au moins deux points";
            }
            if (d.elementId() != null && !ids.containsKey(d.elementId())) return where + "le tracé " + d.id() + " suit un élément absent";
        }
        return null;
    }
}
