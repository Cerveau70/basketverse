package com.basketverse.backend.api;

import com.jayway.jsonpath.JsonPath;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** Outillage commun : MockMvc avec la vraie chaîne de sécurité, connexion des comptes de démonstration. */
abstract class ApiTestSupport {

    static final String PASSWORD = "Test-Password-2027";

    @Autowired
    WebApplicationContext context;

    MockMvc mvc;

    @BeforeEach
    void setUpMvc() {
        mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
    }

    static RequestPostProcessor ip(String address) {
        return r -> {
            r.setRemoteAddr(address);
            return r;
        };
    }

    MockHttpServletResponse loginResponse(String email, String password, String address) throws Exception {
        return mvc.perform(post("/api/v1/auth/login").with(ip(address))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}"))
                .andReturn().getResponse();
    }

    /** Jeton d'accès d'un compte de démonstration (ex. « coach »). */
    String token(String who) throws Exception {
        MockHttpServletResponse r = loginResponse(who + "@basketverse.local", PASSWORD, "10.1.0." + Math.abs(who.hashCode() % 200));
        if (r.getStatus() != 200) throw new IllegalStateException("Connexion impossible pour " + who + " : " + r.getContentAsString());
        return JsonPath.read(r.getContentAsString(), "$.accessToken");
    }

    static String bearer(String token) {
        return "Bearer " + token;
    }

    static Cookie refreshCookie(MockHttpServletResponse r) {
        String header = r.getHeaders("Set-Cookie").stream().filter(h -> h.startsWith("bv_refresh=")).findFirst().orElseThrow();
        String value = header.substring("bv_refresh=".length(), header.indexOf(';'));
        return new Cookie("bv_refresh", value);
    }
}
