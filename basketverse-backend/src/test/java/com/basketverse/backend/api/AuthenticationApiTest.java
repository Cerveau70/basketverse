package com.basketverse.backend.api;

import com.basketverse.backend.audit.AuditLogRepository;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.ActiveProfiles;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** §10 : JWT court + rafraîchissement, BCrypt, limitation de débit, erreurs normalisées. */
@SpringBootTest
@ActiveProfiles("test")
class AuthenticationApiTest extends ApiTestSupport {

    @Autowired
    AuditLogRepository auditLog;

    @Test
    void connexionReussieRenvoieUnJetonCourtEtUnCookieProtege() throws Exception {
        MockHttpServletResponse r = loginResponse("COACH@basketverse.local ", PASSWORD, "10.2.0.1");
        assertThat(r.getStatus()).isEqualTo(200);
        assertThat(r.getContentAsString()).contains("\"tokenType\":\"Bearer\"").contains("\"expiresIn\":900");
        String cookie = r.getHeaders("Set-Cookie").stream().filter(h -> h.startsWith("bv_refresh=")).findFirst().orElseThrow();
        assertThat(cookie).contains("HttpOnly").contains("SameSite=Strict").contains("Path=/api/v1/auth");
        assertThat(r.getContentAsString()).doesNotContain("password").doesNotContain("refresh");
    }

    @Test
    void mauvaisMotDePasseRefuseAvecUnProblemeNormalise() throws Exception {
        mvc.perform(post("/api/v1/auth/login").with(ip("10.2.0.2")).contentType("application/json")
                        .content("{\"email\":\"coach@basketverse.local\",\"password\":\"mauvais-mot-de-passe\"}"))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string("Content-Type", "application/problem+json"))
                .andExpect(jsonPath("$.code").value("INVALID_CREDENTIALS"))
                .andExpect(jsonPath("$.traceId").exists());
        assertThat(auditLog.findByAction("LOGIN_FAILED")).isNotEmpty();
    }

    @Test
    void entreeInvalideRefusee() throws Exception {
        mvc.perform(post("/api/v1/auth/login").with(ip("10.2.0.3")).contentType("application/json")
                        .content("{\"email\":\"pas-un-email\",\"password\":\"x\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
    }

    @Test
    void limitationDeDebitApresCinqEchecs() throws Exception {
        for (int i = 0; i < 5; i++) {
            assertThat(loginResponse("adjoint@basketverse.local", "faux-mot-de-passe", "10.2.0.4").getStatus()).isEqualTo(401);
        }
        MockHttpServletResponse blocked = loginResponse("adjoint@basketverse.local", PASSWORD, "10.2.0.4");
        assertThat(blocked.getStatus()).isEqualTo(429);
        assertThat(blocked.getContentAsString()).contains("TOO_MANY_ATTEMPTS");
        // Une autre adresse n'est pas pénalisée
        assertThat(loginResponse("adjoint@basketverse.local", PASSWORD, "10.2.0.5").getStatus()).isEqualTo(200);
    }

    @Test
    void sansJetonOuAvecUnJetonFalsifie401() throws Exception {
        mvc.perform(get("/api/v1/me")).andExpect(status().isUnauthorized()).andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
        String forged = token("coach");
        forged = forged.substring(0, forged.length() - 3) + (forged.endsWith("A") ? "BBB" : "AAA");
        mvc.perform(get("/api/v1/me").header("Authorization", bearer(forged))).andExpect(status().isUnauthorized());
    }

    @Test
    void rotationDuJetonDeRafraichissementEtDetectionDeReutilisation() throws Exception {
        MockHttpServletResponse login = loginResponse("prepa@basketverse.local", PASSWORD, "10.2.0.6");
        Cookie first = refreshCookie(login);

        // Sans l'en-tête anti-CSRF : refusé
        mvc.perform(post("/api/v1/auth/refresh").cookie(first)).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("CSRF_HEADER_MISSING"));

        MockHttpServletResponse rotated = mvc.perform(post("/api/v1/auth/refresh").cookie(first).header("X-Requested-With", "basketverse"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.accessToken").exists()).andReturn().getResponse();
        Cookie second = refreshCookie(rotated);
        assertThat(second.getValue()).isNotEqualTo(first.getValue());

        // Réutiliser l'ancien jeton révoque toute la famille, y compris le nouveau
        mvc.perform(post("/api/v1/auth/refresh").cookie(first).header("X-Requested-With", "basketverse"))
                .andExpect(status().isUnauthorized()).andExpect(jsonPath("$.code").value("INVALID_REFRESH_TOKEN"));
        mvc.perform(post("/api/v1/auth/refresh").cookie(second).header("X-Requested-With", "basketverse"))
                .andExpect(status().isUnauthorized());
        assertThat(auditLog.findByAction("REFRESH_REUSE_DETECTED")).isNotEmpty();
    }

    @Test
    void deconnexionRevoqueLeJetonEtEffaceLeCookie() throws Exception {
        Cookie c = refreshCookie(loginResponse("admin@basketverse.local", PASSWORD, "10.2.0.7"));
        mvc.perform(post("/api/v1/auth/logout").cookie(c).header("X-Requested-With", "basketverse"))
                .andExpect(status().isNoContent())
                .andExpect(header().string("Set-Cookie", org.hamcrest.Matchers.containsString("Max-Age=0")));
        mvc.perform(post("/api/v1/auth/refresh").cookie(c).header("X-Requested-With", "basketverse"))
                .andExpect(status().isUnauthorized());
    }
}
