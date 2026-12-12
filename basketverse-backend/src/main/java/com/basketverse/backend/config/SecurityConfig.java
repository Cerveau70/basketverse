package com.basketverse.backend.config;

import com.basketverse.backend.common.Problems;
import com.nimbusds.jose.jwk.source.ImmutableSecret;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AbstractAuthenticationToken;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.AccessDeniedHandler;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.util.List;

/**
 * Sécurité de l'API (§10) : jetons d'accès JWT courts signés HS256, API sans session,
 * CORS restreint, erreurs 401/403 normalisées, en-têtes de sécurité.
 */
@Configuration
@EnableConfigurationProperties(SecurityProperties.class)
public class SecurityConfig {

    public static final String CSRF_HEADER = "X-Requested-With";
    public static final String CSRF_HEADER_VALUE = "basketverse";

    @Bean
    SecurityFilterChain api(HttpSecurity http, JwtDecoder decoder, SecurityProperties props) throws Exception {
        AuthenticationEntryPoint unauthorized = (req, res, ex) ->
                Problems.write(res, HttpStatus.UNAUTHORIZED, "UNAUTHENTICATED", "Authentification requise");
        AccessDeniedHandler forbidden = (req, res, ex) ->
                Problems.write(res, HttpStatus.FORBIDDEN, "ACCESS_DENIED", "Accès refusé");

        http
                .csrf(c -> c.disable()) // API sans cookie d'authentification ; le cookie de rafraîchissement exige un en-tête dédié
                .cors(c -> c.configurationSource(corsSource(props)))
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(a -> a
                        .requestMatchers(HttpMethod.GET, "/api/v1/health").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/v1/auth/login", "/api/v1/auth/refresh", "/api/v1/auth/logout").permitAll()
                        .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()
                        .requestMatchers("/error").permitAll()
                        // Lecture vidéo : l'élément <video> n'envoie pas de jeton ; adresse signée vérifiée par VideoController
                        .requestMatchers(HttpMethod.GET, "/api/v1/videos/*/stream").permitAll()
                        // Canal temps réel : la poignée de main WebSocket est authentifiée par un ticket à usage unique
                        .requestMatchers(HttpMethod.GET, "/api/v1/realtime").permitAll()
                        .anyRequest().authenticated())
                .oauth2ResourceServer(o -> o
                        .jwt(j -> j.decoder(decoder).jwtAuthenticationConverter(SecurityConfig::toAuthentication))
                        .authenticationEntryPoint(unauthorized)
                        .accessDeniedHandler(forbidden))
                .exceptionHandling(e -> e.authenticationEntryPoint(unauthorized).accessDeniedHandler(forbidden))
                .headers(h -> h
                        .contentSecurityPolicy(c -> c.policyDirectives("default-src 'none'; frame-ancestors 'none'"))
                        .frameOptions(Customizer.withDefaults()));
        return http.build();
    }

    /** Le jeton ne porte que l'identité et le drapeau administrateur ; les rôles d'équipe sont relus à chaque requête. */
    static AbstractAuthenticationToken toAuthentication(Jwt jwt) {
        List<GrantedAuthority> authorities = Boolean.TRUE.equals(jwt.getClaimAsBoolean("adm"))
                ? List.of(new SimpleGrantedAuthority("ROLE_ADMIN"), new SimpleGrantedAuthority("ROLE_USER"))
                : List.of(new SimpleGrantedAuthority("ROLE_USER"));
        return new JwtAuthenticationToken(jwt, authorities, jwt.getSubject());
    }

    @Bean
    SecretKey jwtKey(SecurityProperties props) {
        String secret = props.jwt().secret();
        if (secret == null || secret.getBytes(StandardCharsets.UTF_8).length < 32) {
            throw new IllegalStateException("basketverse.security.jwt.secret doit contenir au moins 32 octets (variable BASKETVERSE_JWT_SECRET)");
        }
        return new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256");
    }

    @Bean
    JwtEncoder jwtEncoder(SecretKey jwtKey) {
        return new NimbusJwtEncoder(new ImmutableSecret<>(jwtKey));
    }

    @Bean
    JwtDecoder jwtDecoder(SecretKey jwtKey, SecurityProperties props) {
        NimbusJwtDecoder decoder = NimbusJwtDecoder.withSecretKey(jwtKey).macAlgorithm(MacAlgorithm.HS256).build();
        decoder.setJwtValidator(JwtValidators.createDefaultWithIssuer(props.jwt().issuer()));
        return decoder;
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder(12);
    }

    /** CORS restreint (§10). Pas un bean : Spring MVC expose déjà une CorsConfigurationSource interne. */
    static CorsConfigurationSource corsSource(SecurityProperties props) {
        CorsConfiguration c = new CorsConfiguration();
        c.setAllowedOrigins(props.corsAllowedOrigins());
        c.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        c.setAllowedHeaders(List.of("Authorization", "Content-Type", CSRF_HEADER));
        c.setAllowCredentials(true);
        c.setMaxAge(3600L);
        // Canal temps réel : poignée de main WebSocket authentifiée par un ticket à usage unique (jamais par cookie),
        // donc sans risque de requête intersite ; le desktop s'y connecte directement depuis son relais local.
        CorsConfiguration ws = new CorsConfiguration();
        ws.setAllowedOriginPatterns(List.of("*"));
        ws.setAllowedMethods(List.of("GET"));
        ws.setAllowCredentials(false);
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/api/v1/realtime", ws);
        source.registerCorsConfiguration("/api/**", c);
        return source;
    }
}
