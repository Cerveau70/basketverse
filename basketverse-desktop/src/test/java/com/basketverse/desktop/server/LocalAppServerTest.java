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
}
