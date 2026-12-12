package com.basketverse.backend.dev;

import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.List;

/**
 * Équipe de démonstration : Golden State Warriors, saison 2026-2027. Instantané factuel (effectif, blessures,
 * calendrier, scores et feuilles de match) tiré de l'API publique d'ESPN, rangé dans {@code demo/warriors-2026-27.json}.
 * Les photos et le logo ne sont pas dans le dépôt : seules leurs adresses y figurent (voir {@link DemoMediaSeeder}).
 */
public record DemoTeamData(String source, TeamInfo team, List<PlayerInfo> players, List<GameInfo> games) {

    public static final String RESOURCE = "/demo/warriors-2026-27.json";

    public record TeamInfo(String name, String abbreviation, String color, String alternateColor, String record, String logo, String venue) {}

    public record Injury(String status, String detail, String returnDate, String date) {}

    public record PlayerInfo(String espnId, String firstName, String lastName, Integer number, String position, Integer heightCm,
                             String birthDate, String college, Integer experience, String headshot, Injury injury) {}

    /** Ligne de feuille de match : tirs [réussis, tentés], compteurs et minutes. */
    public record BoxLine(String espnId, boolean starter, int min, int[] fg2, int[] fg3, int[] ft,
                          int oreb, int dreb, int ast, int stl, int blk, int tov, int pf, int pts) {}

    /** Match : date et heure en temps universel (GMT), comme les affiches des ligues. */
    public record GameInfo(String espnId, String dateUtc, String timeUtc, String opponent, boolean home, String venue, String city,
                           String seasonType, boolean completed, Integer ourScore, Integer theirScore, List<BoxLine> box) {}

    private static DemoTeamData cached;

    public static synchronized DemoTeamData load() {
        if (cached != null) return cached;
        try (InputStream in = DemoTeamData.class.getResourceAsStream(RESOURCE)) {
            if (in == null) throw new IllegalStateException("Ressource absente : " + RESOURCE);
            cached = JsonMapper.builder().disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES).build().readValue(in, DemoTeamData.class);
            return cached;
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** Postes du profil basket (meneur à pivot) déduits du poste ESPN (G, F, C) et de la taille : principal puis secondaire. */
    public static String[] positions(PlayerInfo p) {
        int h = p.heightCm() == null ? 198 : p.heightCm();
        return switch (p.position() == null ? "F" : p.position()) {
            case "G", "PG", "SG" -> h <= 188 ? new String[] {"pg", "sg"} : new String[] {"sg", "sf"};
            case "C" -> new String[] {"c", "pf"};
            default -> h >= 204 ? new String[] {"pf", "c"} : new String[] {"sf", "pf"};
        };
    }

    /** Les cinq titulaires du dernier match joué (identifiants ESPN). */
    public List<String> lastStarters() {
        return games.stream().filter(GameInfo::completed).reduce((a, b) -> b)
                .map(g -> g.box().stream().filter(BoxLine::starter).map(BoxLine::espnId).toList()).orElse(List.of());
    }
}
