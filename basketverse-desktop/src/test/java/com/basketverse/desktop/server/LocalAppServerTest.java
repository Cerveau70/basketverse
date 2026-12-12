package com.basketverse.desktop.server;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class LocalAppServerTest {

    @TempDir
    Path tmp;
    private LocalAppServer server;
    private final HttpClient http = HttpClient.newBuilder().proxy(HttpClient.Builder.NO_PROXY).build();
    private byte[] video;

    @BeforeEach
    void setUp() throws Exception {
        Path web = Files.createDirectories(tmp.resolve("dist"));
        Files.writeString(web.resolve("index.html"), "<!doctype html><title>bv</title>");
        Files.writeString(tmp.resolve("secret.txt"), "ne doit pas sortir");
        video = new byte[10_000];
        for (int i = 0; i < video.length; i++) video[i] = (byte) i;
        Files.write(tmp.resolve("match.mp4"), video);
        server = new LocalAppServer(web, "http://localhost:5173");
        server.start();
    }

    @AfterEach
    void tearDown() {
        server.close();
        if (backend != null) backend.stop(0);
    }

    private com.sun.net.httpserver.HttpServer backend;

    /** Faux backend : renvoie la méthode, le corps et l'en-tête Authorization reçus, et pose un cookie. */
    private java.net.URI startBackend() throws Exception {
        backend = com.sun.net.httpserver.HttpServer.create(new java.net.InetSocketAddress(java.net.InetAddress.getLoopbackAddress(), 0), 0);
        backend.createContext("/api/", ex -> {
            byte[] in = ex.getRequestBody().readAllBytes();
            String json = "{\"method\":\"" + ex.getRequestMethod() + "\",\"path\":\"" + ex.getRequestURI() + "\",\"auth\":\""
                    + ex.getRequestHeaders().getFirst("Authorization") + "\",\"body\":" + (in.length == 0 ? "null" : new String(in)) + "}";
            ex.getResponseHeaders().add("Set-Cookie", "bv_refresh=abc; Path=/api/v1/auth; HttpOnly; SameSite=Strict");
            ex.getResponseHeaders().add("Content-Type", "application/json");
            byte[] out = json.getBytes();
            ex.sendResponseHeaders(ex.getRequestURI().getPath().endsWith("/logout") ? 204 : 200, ex.getRequestURI().getPath().endsWith("/logout") ? -1 : out.length);
            if (!ex.getRequestURI().getPath().endsWith("/logout")) ex.getResponseBody().write(out);
            ex.close();
        });
        backend.start();
        return java.net.URI.create("http://127.0.0.1:" + backend.getAddress().getPort());
    }

    @Test
    void relaieLApiSurLaMemeOrigine() throws Exception {
        server.close();
        server = new LocalAppServer(tmp.resolve("dist"), null, startBackend());
        server.start();
        HttpResponse<String> r = http.send(HttpRequest.newBuilder(URI.create(server.origin() + "/api/v1/auth/login?x=1"))
                .header("Authorization", "Bearer t0k3n").header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString("{\"email\":\"a@b.c\"}")).build(), HttpResponse.BodyHandlers.ofString());
        assertEquals(200, r.statusCode());
        assertTrue(r.body().contains("\"method\":\"POST\""), r.body());
        assertTrue(r.body().contains("/api/v1/auth/login?x=1"));
        assertTrue(r.body().contains("Bearer t0k3n"));
        assertTrue(r.body().contains("a@b.c"));
        assertTrue(r.headers().firstValue("Set-Cookie").orElse("").contains("SameSite=Strict"));
        HttpResponse<String> noContent = http.send(HttpRequest.newBuilder(URI.create(server.origin() + "/api/v1/auth/logout"))
                .POST(HttpRequest.BodyPublishers.noBody()).build(), HttpResponse.BodyHandlers.ofString());
        assertEquals(204, noContent.statusCode());
    }

    /** Vidéo de 24 Mo envoyée puis relue par plages à travers le relais, en flux (F-VID-01, streaming par plages). */
    @Test
    void relaieEnFluxLesEnvoisVolumineuxEtLesPlages() throws Exception {
        byte[] big = new byte[24 * 1024 * 1024];
        for (int i = 0; i < big.length; i++) big[i] = (byte) (i * 31);
        backend = com.sun.net.httpserver.HttpServer.create(new java.net.InetSocketAddress(java.net.InetAddress.getLoopbackAddress(), 0), 0);
        backend.createContext("/api/v1/teams/t/videos", ex -> {
            long n = 0;
            byte[] buf = new byte[65536];
            int r;
            try (var in = ex.getRequestBody()) {
                while ((r = in.read(buf)) != -1) n += r;
            }
            byte[] out = ("{\"received\":" + n + ",\"type\":\"" + ex.getRequestHeaders().getFirst("Content-Type") + "\"}").getBytes();
            ex.sendResponseHeaders(201, out.length);
            ex.getResponseBody().write(out);
            ex.close();
        });
        backend.createContext("/api/v1/videos/v/stream", ex -> {
            String range = ex.getRequestHeaders().getFirst("Range");
            assertEquals("bytes=1000-1999", range);
            ex.getResponseHeaders().add("Content-Range", "bytes 1000-1999/" + big.length);
            ex.getResponseHeaders().add("Content-Type", "video/mp4");
            ex.sendResponseHeaders(206, 1000);
            ex.getResponseBody().write(big, 1000, 1000);
            ex.close();
        });
        backend.start();
        server.close();
        server = new LocalAppServer(tmp.resolve("dist"), null, java.net.URI.create("http://127.0.0.1:" + backend.getAddress().getPort()));
        server.start();

        HttpResponse<String> up = http.send(HttpRequest.newBuilder(URI.create(server.origin() + "/api/v1/teams/t/videos?title=x"))
                .header("Content-Type", "video/mp4").POST(HttpRequest.BodyPublishers.ofByteArray(big)).build(), HttpResponse.BodyHandlers.ofString());
        assertEquals(201, up.statusCode());
        assertEquals("{\"received\":" + big.length + ",\"type\":\"video/mp4\"}", up.body());

        HttpResponse<byte[]> part = get("/api/v1/videos/v/stream?st=abc", "Range", "bytes=1000-1999");
        assertEquals(206, part.statusCode());
        assertEquals("bytes 1000-1999/" + big.length, part.headers().firstValue("Content-Range").orElse(""));
        assertArrayEquals(java.util.Arrays.copyOfRange(big, 1000, 2000), part.body());
    }

    @Test
    void backendInjoignable502Normalise() throws Exception {
        server.close();
        server = new LocalAppServer(tmp.resolve("dist"), null, URI.create("http://127.0.0.1:1"));
        server.start();
        HttpResponse<String> r = http.send(HttpRequest.newBuilder(URI.create(server.origin() + "/api/v1/me")).build(), HttpResponse.BodyHandlers.ofString());
        assertEquals(502, r.statusCode());
        assertTrue(r.body().contains("BACKEND_UNREACHABLE"));
    }

    private HttpResponse<byte[]> get(String path, String... headers) throws Exception {
        HttpRequest.Builder b = HttpRequest.newBuilder(URI.create(server.origin() + path));
        for (int i = 0; i < headers.length; i += 2) b.header(headers[i], headers[i + 1]);
        return http.send(b.build(), HttpResponse.BodyHandlers.ofByteArray());
    }

    @Test
    void sertLeBuildEtLaPolitiqueDeSecurite() throws Exception {
        HttpResponse<byte[]> r = get("/");
        assertEquals(200, r.statusCode());
        assertTrue(r.headers().firstValue("Content-Security-Policy").orElse("").contains("default-src 'self'"));
    }

    @Test
    void refuseLaTraverseeDeRepertoire() throws Exception {
        HttpResponse<byte[]> r = get("/..%2Fsecret.txt");
        assertTrue(r.statusCode() == 403 || !new String(r.body()).contains("ne doit pas sortir"));
    }

    @Test
    void lecturePartielleDUneVideo() throws Exception {
        String token = server.registerMedia(tmp.resolve("match.mp4"));
        HttpResponse<byte[]> r = get("/local-media/" + token, "Range", "bytes=100-199");
        assertEquals(206, r.statusCode());
        assertEquals("bytes 100-199/10000", r.headers().firstValue("Content-Range").orElseThrow());
        byte[] expected = new byte[100];
        System.arraycopy(video, 100, expected, 0, 100);
        assertArrayEquals(expected, r.body());
        assertEquals("video/mp4", r.headers().firstValue("Content-Type").orElseThrow());
    }

    @Test
    void plageInvalide416EtJetonInconnu404() throws Exception {
        String token = server.registerMedia(tmp.resolve("match.mp4"));
        assertEquals(416, get("/local-media/" + token, "Range", "bytes=20000-").statusCode());
        assertEquals(404, get("/local-media/00000000-0000-0000-0000-000000000000").statusCode());
        assertEquals(404, get("/local-media/../secret.txt").statusCode());
    }

    @Test
    void corsUniquementPourLOrigineDeDeveloppement() throws Exception {
        String token = server.registerMedia(tmp.resolve("match.mp4"));
        assertEquals("http://localhost:5173",
                get("/local-media/" + token, "Origin", "http://localhost:5173").headers().firstValue("Access-Control-Allow-Origin").orElse(""));
        assertTrue(get("/local-media/" + token, "Origin", "https://evil.example").headers().firstValue("Access-Control-Allow-Origin").isEmpty());
    }

    @Test
    void analyseDesPlages() {
        assertArrayEquals(new long[] {0, 99}, LocalAppServer.parseRange("bytes=0-99", 1000).orElseThrow());
        assertArrayEquals(new long[] {900, 999}, LocalAppServer.parseRange("bytes=-100", 1000).orElseThrow());
        assertArrayEquals(new long[] {500, 999}, LocalAppServer.parseRange("bytes=500-", 1000).orElseThrow());
        assertArrayEquals(new long[] {500, 999}, LocalAppServer.parseRange("bytes=500-5000", 1000).orElseThrow());
        assertTrue(LocalAppServer.parseRange("bytes=1000-", 1000).isEmpty());
        assertTrue(LocalAppServer.parseRange("bytes=5-1", 1000).isEmpty());
        assertTrue(LocalAppServer.parseRange("items=0-1", 1000).isEmpty());
    }

    @Test
    void laPolitiqueDeSecuriteAutoriseSeulementLeCanalTempsReelDuBackend() {
        assertEquals("'self' ws://127.0.0.1:8080", LocalAppServer.connectSources(java.net.URI.create("http://127.0.0.1:8080")));
        assertEquals("'self' wss://api.club.example", LocalAppServer.connectSources(java.net.URI.create("https://api.club.example")));
    }
}
