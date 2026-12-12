package com.basketverse.backend.user;

import com.basketverse.backend.common.ApiException;
import com.basketverse.backend.common.CurrentUser;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.regex.Pattern;

/**
 * Visites guidées (F-IMM-03) : le serveur retient, pour chaque utilisateur, les visites déjà vues, afin que la
 * visite de son rôle ne soit proposée automatiquement qu'une fois, sur tous ses appareils. Elle reste relançable
 * à tout moment depuis l'interface.
 */
@RestController
public class TourController {

    static final Pattern KEY = Pattern.compile("[A-Z_]{2,40}-[0-9]{1,4}");
    public record TourState(String key, String outcome, Instant at) {}
    public record Outcome(String outcome) {}

    private final JdbcTemplate jdbc;

    public TourController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping("/api/v1/me/tours")
    @Transactional(readOnly = true)
    public List<TourState> tours() {
        return jdbc.query("SELECT tour_key, outcome, completed_at FROM user_tour WHERE user_id = ? ORDER BY completed_at",
                (rs, i) -> new TourState(rs.getString(1), rs.getString(2), rs.getTimestamp(3).toInstant()), CurrentUser.get().id());
    }

    /** Enregistre la fin d'une visite : COMPLETED (suivie jusqu'au bout) ou SKIPPED (passée). Idempotent. */
    @PutMapping("/api/v1/me/tours/{key}")
    @Transactional
    public TourState complete(@PathVariable String key, @RequestBody Outcome body) {
        if (!KEY.matcher(key).matches()) throw new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "INVALID_TOUR", "Visite inconnue");
        String outcome = body == null ? null : body.outcome();
        if (!"COMPLETED".equals(outcome) && !"SKIPPED".equals(outcome)) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "INVALID_OUTCOME", "Issue attendue : COMPLETED ou SKIPPED");
        }
        Instant now = Instant.now();
        var user = CurrentUser.get().id();
        int n = jdbc.update("UPDATE user_tour SET outcome = ?, completed_at = ? WHERE user_id = ? AND tour_key = ?", outcome, Timestamp.from(now), user, key);
        if (n == 0) {
            try {
                jdbc.update("INSERT INTO user_tour (user_id, tour_key, outcome, completed_at) VALUES (?, ?, ?, ?)", user, key, outcome, Timestamp.from(now));
            } catch (DuplicateKeyException ignored) {
                // enregistrement concurrent de la même visite : déjà fait
            }
        }
        return new TourState(key, outcome, now);
    }
}
