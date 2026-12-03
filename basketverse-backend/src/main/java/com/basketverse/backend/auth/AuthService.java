package com.basketverse.backend.auth;

import com.basketverse.backend.audit.AuditService;
import com.basketverse.backend.common.ApiException;
import com.basketverse.backend.config.SecurityProperties;
import com.basketverse.backend.user.AppUser;
import com.basketverse.backend.user.AppUserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

/** Connexion, rotation des jetons de rafraîchissement, déconnexion (§10). */
@Service
public class AuthService {

    /** Résultat transmis au contrôleur : le secret de rafraîchissement part dans un cookie HttpOnly. */
    public record Session(AppUser user, String accessToken, long expiresIn, String refreshSecret) {}

    private final AppUserRepository users;
    private final RefreshTokenRepository refreshTokens;
    private final TokenService tokens;
    private final PasswordEncoder passwords;
    private final LoginRateLimiter rateLimiter;
    private final AuditService audit;
    private final SecurityProperties props;
    /** Empreinte factice : même coût de calcul que l'utilisateur existe ou non (pas d'énumération par le temps). */
    private final String dummyHash;

    public AuthService(AppUserRepository users, RefreshTokenRepository refreshTokens, TokenService tokens,
                       PasswordEncoder passwords, LoginRateLimiter rateLimiter, AuditService audit, SecurityProperties props) {
        this.users = users;
        this.refreshTokens = refreshTokens;
        this.tokens = tokens;
        this.passwords = passwords;
        this.rateLimiter = rateLimiter;
        this.audit = audit;
        this.props = props;
        this.dummyHash = passwords.encode(UUID.randomUUID().toString());
    }

    @Transactional
    public Session login(String rawEmail, String password, String ip) {
        String email = AppUser.normalizeEmail(rawEmail);
        if (rateLimiter.isBlocked(ip, email)) {
            audit.record(null, "LOGIN_RATE_LIMITED", ip, email);
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "TOO_MANY_ATTEMPTS", "Trop de tentatives, réessayez dans une minute");
        }
        Optional<AppUser> found = users.findByEmail(email);
        boolean ok = passwords.matches(password == null ? "" : password, found.map(AppUser::getPasswordHash).orElse(dummyHash))
                && found.isPresent() && found.get().isActive();
        if (!ok) {
            rateLimiter.recordFailure(ip, email);
            audit.record(found.map(AppUser::getId).orElse(null), "LOGIN_FAILED", ip, email);
            throw new ApiException(HttpStatus.UNAUTHORIZED, "INVALID_CREDENTIALS", "E-mail ou mot de passe incorrect");
        }
        AppUser user = found.get();
        rateLimiter.recordSuccess(ip, email);
        audit.record(user.getId(), "LOGIN", ip, null);
        return issue(user, UUID.randomUUID(), Instant.now());
    }

    @Transactional(noRollbackFor = ApiException.class)
    public Session refresh(String secret, String ip) {
        if (secret == null || secret.isBlank()) throw invalidRefresh();
        RefreshToken current = refreshTokens.findByTokenHash(TokenService.hash(secret)).orElseThrow(this::invalidRefresh);
        Instant now = Instant.now();
        if (current.isRevoked()) {
            // Réutilisation d'un jeton déjà échangé : vol probable, toute la session est révoquée.
            refreshTokens.revokeFamily(current.getFamilyId(), now);
            audit.record(current.getUserId(), "REFRESH_REUSE_DETECTED", ip, current.getFamilyId().toString());
            throw invalidRefresh();
        }
        if (current.isExpired(now)) throw invalidRefresh();
        AppUser user = users.findById(current.getUserId()).filter(AppUser::isActive).orElseThrow(this::invalidRefresh);
        current.revoke(now);
        return issue(user, current.getFamilyId(), now);
    }

    @Transactional
    public void logout(String secret, String ip) {
        if (secret == null || secret.isBlank()) return;
        refreshTokens.findByTokenHash(TokenService.hash(secret)).ifPresent(t -> {
            refreshTokens.revokeFamily(t.getFamilyId(), Instant.now());
            audit.record(t.getUserId(), "LOGOUT", ip, null);
        });
    }

    private Session issue(AppUser user, UUID family, Instant now) {
        String secret = tokens.newRefreshSecret();
        refreshTokens.save(new RefreshToken(user.getId(), family, TokenService.hash(secret), now.plus(props.jwt().refreshTtl())));
        return new Session(user, tokens.accessToken(user, now), tokens.accessTtlSeconds(), secret);
    }

    private ApiException invalidRefresh() {
        return new ApiException(HttpStatus.UNAUTHORIZED, "INVALID_REFRESH_TOKEN", "Session expirée, reconnectez-vous");
    }
}
