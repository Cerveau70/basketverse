package com.basketverse.backend.video;

import org.springframework.stereotype.Component;

import javax.crypto.Mac;
import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;
import java.util.UUID;

/**
 * Jetons de lecture vidéo. L'élément {@code <video>} ne peut pas envoyer l'en-tête Authorization :
 * le client obtient (authentifié) une adresse signée, valable pour une vidéo, un utilisateur et quelques heures.
 * Les droits sont revérifiés à chaque requête de lecture, donc un retrait d'équipe prend effet immédiatement.
 */
@Component
public class StreamTokens {

    public static final Duration TTL = Duration.ofHours(6);

    public record Claims(UUID mediaId, UUID userId, boolean admin, Instant expiresAt) {}

    private final SecretKey key;
    private final Clock clock = Clock.systemUTC();

    public StreamTokens(SecretKey jwtKey) {
        this.key = jwtKey;
    }

    public String issue(UUID mediaId, UUID userId, boolean admin) {
        Instant exp = Instant.now(clock).plus(TTL);
        String payload = "stream|" + mediaId + "|" + userId + "|" + (admin ? 1 : 0) + "|" + exp.getEpochSecond();
        return b64(payload.getBytes(StandardCharsets.UTF_8)) + "." + b64(sign(payload));
    }

    public Instant expiry(String token) {
        return verify(token).map(Claims::expiresAt).orElseThrow();
    }

    public Optional<Claims> verify(String token) {
        if (token == null) return Optional.empty();
        int dot = token.indexOf('.');
        if (dot <= 0) return Optional.empty();
        try {
            String payload = new String(Base64.getUrlDecoder().decode(token.substring(0, dot)), StandardCharsets.UTF_8);
            byte[] sig = Base64.getUrlDecoder().decode(token.substring(dot + 1));
            if (!MessageDigest.isEqual(sig, sign(payload))) return Optional.empty();
            String[] p = payload.split("\\|");
            if (p.length != 5 || !"stream".equals(p[0])) return Optional.empty();
            Instant exp = Instant.ofEpochSecond(Long.parseLong(p[4]));
            if (Instant.now(clock).isAfter(exp)) return Optional.empty();
            return Optional.of(new Claims(UUID.fromString(p[1]), UUID.fromString(p[2]), "1".equals(p[3]), exp));
        } catch (IllegalArgumentException e) {
            return Optional.empty();
        }
    }

    private byte[] sign(String payload) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(key);
            return mac.doFinal(payload.getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String b64(byte[] b) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(b);
    }
}
