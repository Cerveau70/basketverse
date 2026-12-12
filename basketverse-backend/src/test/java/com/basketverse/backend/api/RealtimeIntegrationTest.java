package com.basketverse.backend.api;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.ActiveProfiles;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.WebSocket;
import java.time.Duration;
import java.time.LocalDate;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Tableau de bord temps réel (feuille de route, phase 6b) : canal WebSocket réel sur un serveur démarré. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
class RealtimeIntegrationTest {

    @LocalServerPort
    int port;

    final HttpClient http = HttpClient.newHttpClient();

    String post(String path, String token, String body) throws Exception {
        HttpRequest.Builder b = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
                .header("Content-Type", "application/json").header("X-Requested-With", "basketverse")
                .POST(HttpRequest.BodyPublishers.ofString(body));
        if (token != null) b.header("Authorization", "Bearer " + token);
        HttpResponse<String> r = http.send(b.build(), HttpResponse.BodyHandlers.ofString());
        assertTrue(r.statusCode() < 300, path + " → " + r.statusCode() + " " + r.body());
        return r.body();
    }

    String get(String path, String token) throws Exception {
        return http.send(HttpRequest.newBuilder(URI.create("http://localhost:" + port + path)).header("Authorization", "Bearer " + token).build(),
                HttpResponse.BodyHandlers.ofString()).body();
    }

    String login(String who) throws Exception {
        return JsonPath.read(post("/api/v1/auth/login", null, "{\"email\":\"" + who + "@basketverse.local\",\"password\":\"" + ApiTestSupport.PASSWORD + "\"}"), "$.accessToken");
    }

    record Socket(WebSocket ws, BlockingQueue<String> messages, CompletableFuture<Integer> closed) {}

    Socket connect(String url) throws Exception {
        BlockingQueue<String> q = new LinkedBlockingQueue<>();
        CompletableFuture<Integer> closed = new CompletableFuture<>();
        // Origine étrangère, comme la page du desktop servie par son relais local sur un port aléatoire
        WebSocket ws = http.newWebSocketBuilder().header("Origin", "http://127.0.0.1:51234").buildAsync(URI.create(url), new WebSocket.Listener() {
            final StringBuilder buf = new StringBuilder();
            @Override
            public CompletionStage<?> onText(WebSocket w, CharSequence data, boolean last) {
                buf.append(data);
                if (last) { q.add(buf.toString()); buf.setLength(0); }
                w.request(1);
                return null;
            }
            @Override
            public CompletionStage<?> onClose(WebSocket w, int code, String reason) {
                closed.complete(code);
                return null;
            }
        }).get(5, TimeUnit.SECONDS);
        return new Socket(ws, q, closed);
    }

    @Test
    void lesAbonnesSontPrevenusDesChangementsDeLeurEquipe() throws Exception {
        String coach = login("coach");
        String teamId = JsonPath.read(get("/api/v1/teams", coach), "$[0].id");

        // Ticket à usage unique ; l'adresse renvoyée pointe vers le serveur appelé
        String ticket = post("/api/v1/realtime/ticket", coach, "{}");
        String url = JsonPath.read(ticket, "$.url");
        assertTrue(url.startsWith("ws://localhost:" + port + "/api/v1/realtime?ticket="), url);
        Socket s = connect(url);

        // Abonnement refusé à une équipe dont on n'est pas membre, accepté pour la sienne
        s.ws().sendText("{\"type\":\"subscribe\",\"teamId\":\"" + UUID.randomUUID() + "\"}", true);
        assertTrue(s.messages().poll(5, TimeUnit.SECONDS).contains("ACCESS_DENIED"));
        s.ws().sendText("{\"type\":\"subscribe\",\"teamId\":\"" + teamId + "\"}", true);
        assertTrue(s.messages().poll(5, TimeUnit.SECONDS).contains("subscribed"));

        // Une écriture réussie (nouveau match) est signalée ; un rejet (400/403) ne l'est pas
        String game = post("/api/v1/teams/" + teamId + "/games", coach,
                "{\"opponentName\":\"Temps Réel BC\",\"date\":\"" + LocalDate.now().plusDays(40) + "\",\"home\":true}");
        String msg = s.messages().poll(5, TimeUnit.SECONDS);
        assertNotNull(msg, "notification attendue");
        assertEquals("changed", JsonPath.read(msg, "$.type"));
        assertEquals(teamId, JsonPath.read(msg, "$.teamId"));
        assertEquals("games", JsonPath.read(msg, "$.topic"));
        HttpResponse<String> denied = http.send(HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/v1/teams/" + teamId + "/games"))
                .header("Authorization", "Bearer " + login("joueur")).header("Content-Type", "application/json").header("X-Requested-With", "basketverse")
                .POST(HttpRequest.BodyPublishers.ofString("{\"opponentName\":\"X\",\"date\":\"2027-01-01\",\"home\":true}")).build(), HttpResponse.BodyHandlers.ofString());
        assertEquals(403, denied.statusCode());
        assertEquals(null, s.messages().poll(1, TimeUnit.SECONDS));

        // Nettoyage (suppression logique) : également signalé
        String id = JsonPath.read(game, "$.id");
        http.send(HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/v1/games/" + id)).header("Authorization", "Bearer " + coach)
                .header("X-Requested-With", "basketverse").DELETE().build(), HttpResponse.BodyHandlers.ofString());
        assertNotNull(s.messages().poll(5, TimeUnit.SECONDS));
        s.ws().sendClose(WebSocket.NORMAL_CLOSURE, "fin");

        // Un ticket ne sert qu'une fois
        Socket again = connect(url);
        assertEquals(1008, again.closed().get(5, TimeUnit.SECONDS));
    }
}
