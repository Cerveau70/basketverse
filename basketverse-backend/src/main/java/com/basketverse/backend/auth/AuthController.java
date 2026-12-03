package com.basketverse.backend.auth;

import com.basketverse.backend.common.ApiException;
import com.basketverse.backend.config.SecurityConfig;
import com.basketverse.backend.config.SecurityProperties;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Duration;
import java.util.UUID;

/**
 * /api/v1/auth — le jeton d'accès est renvoyé dans le corps (gardé en mémoire par le client) ;
 * le jeton de rafraîchissement voyage dans un cookie HttpOnly, SameSite=Strict, limité à /api/v1/auth.
 * refresh et logout exigent l'en-tête X-Requested-With: basketverse (protection CSRF).
 */
@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {

    public record LoginRequest(@NotBlank @Email @Size(max = 254) String email,
                               @NotBlank @Size(min = 8, max = 200) String password) {}

    public record UserView(UUID id, String email, String displayName, boolean admin) {}

    public record TokenResponse(String accessToken, String tokenType, long expiresIn, UserView user) {}

    private static final String COOKIE_PATH = "/api/v1/auth";

    private final AuthService auth;
    private final SecurityProperties props;

    public AuthController(AuthService auth, SecurityProperties props) {
        this.auth = auth;
        this.props = props;
    }

    @PostMapping("/login")
    public ResponseEntity<TokenResponse> login(@Valid @RequestBody LoginRequest body, HttpServletRequest request) {
        return respond(auth.login(body.email(), body.password(), request.getRemoteAddr()));
    }

    @PostMapping("/refresh")
    public ResponseEntity<TokenResponse> refresh(@CookieValue(name = "${basketverse.security.refresh-cookie.name}", required = false) String secret,
                                                 @RequestHeader(name = SecurityConfig.CSRF_HEADER, required = false) String marker,
                                                 HttpServletRequest request) {
        requireMarker(marker);
        return respond(auth.refresh(secret, request.getRemoteAddr()));
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(@CookieValue(name = "${basketverse.security.refresh-cookie.name}", required = false) String secret,
                                       @RequestHeader(name = SecurityConfig.CSRF_HEADER, required = false) String marker,
                                       HttpServletRequest request) {
        requireMarker(marker);
        auth.logout(secret, request.getRemoteAddr());
        return ResponseEntity.noContent().header(HttpHeaders.SET_COOKIE, cookie("", Duration.ZERO).toString()).build();
    }

    private ResponseEntity<TokenResponse> respond(AuthService.Session s) {
        UserView user = new UserView(s.user().getId(), s.user().getEmail(), s.user().getDisplayName(), s.user().isPlatformAdmin());
        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, cookie(s.refreshSecret(), props.jwt().refreshTtl()).toString())
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(new TokenResponse(s.accessToken(), "Bearer", s.expiresIn(), user));
    }

    private ResponseCookie cookie(String value, Duration maxAge) {
        return ResponseCookie.from(props.refreshCookie().name(), value)
                .httpOnly(true)
                .secure(props.refreshCookie().secure())
                .sameSite("Strict")
                .path(COOKIE_PATH)
                .maxAge(maxAge)
                .build();
    }

    private static void requireMarker(String marker) {
        if (!SecurityConfig.CSRF_HEADER_VALUE.equals(marker)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "CSRF_HEADER_MISSING", "En-tête de requête manquant");
        }
    }
}
