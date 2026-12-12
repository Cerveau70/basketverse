package com.basketverse.desktop.server;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.Set;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Serveur HTTP local (127.0.0.1, port aléatoire) qui sert :
 * <ul>
 *   <li>le build React ({@code basketverse-web/dist}) — origine unique du conteneur (§8.2) ;</li>
 *   <li>les médias choisis par l'utilisateur via la boîte de dialogue native, sous un
 *       identifiant opaque, avec requêtes partielles (Range) pour la lecture vidéo et le seek ;</li>
 *   <li>un relais {@code /api/**} vers le backend Spring Boot : l'interface et l'API partagent la même
 *       origine, ce qui permet au cookie de rafraîchissement de rester {@code SameSite=Strict}.</li>
 * </ul>
 * Une origine http locale (plutôt que file://) donne au frontend le même comportement qu'en
 * navigateur : modules ES, fetch, WebCodecs, canvas non « teinté ».
 */
public final class LocalAppServer implements AutoCloseable {

    private static final Pattern RANGE = Pattern.compile("^bytes=(\\d*)-(\\d*)$");
    private static final Pattern TOKEN = Pattern.compile("^[a-f0-9-]{36}$");
    private static final int CHUNK = 1 << 16;

    private final HttpServer http;
    private final Path webRoot;
    private final String extraAllowedOrigin;
    private final Map<String, Path> media = new ConcurrentHashMap<>();
    private final URI apiBase;
    private final HttpClient apiClient = HttpClient.newBuilder()
            .proxy(HttpClient.Builder.NO_PROXY)
            .connectTimeout(Duration.ofSeconds(3))
            .followRedirects(HttpClient.Redirect.NEVER)
            .build();

    /** En-têtes propres à une connexion, jamais relayés (RFC 9110 §7.6.1) ou gérés par le client HTTP. */
    private static final Set<String> HOP_BY_HOP = Set.of("connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
            "te", "trailer", "transfer-encoding", "upgrade", "host", "content-length", "expect", "origin", "referer");

    /**
     * @param webRoot            dossier du build web, ou null en mode développement (Vite)
     * @param extraAllowedOrigin origine du serveur Vite autorisée à lire les médias (CORS), ou null
     */
    public LocalAppServer(Path webRoot, String extraAllowedOrigin) throws IOException {
        this(webRoot, extraAllowedOrigin, URI.create("http://localhost:8080"));
    }

    /**
     * Sources autorisées pour les connexions de la page : elle-même, plus le canal temps réel du backend.
     * Le relais HTTP ne transporte pas les WebSocket : la page se connecte directement au backend, à l'adresse
     * que celui-ci indique (son propre hôte, puisque le relais ne transmet pas l'en-tête Host).
     */
    static String connectSources(URI apiBase) {
        String scheme = "https".equalsIgnoreCase(apiBase.getScheme()) ? "wss" : "ws";
        int port = apiBase.getPort();
        return "'self' " + scheme + "://" + apiBase.getHost() + (port > 0 ? ":" + port : "");
    }

    /** @param apiBase adresse du backend Spring Boot vers laquelle /api est relayé */
    public LocalAppServer(Path webRoot, String extraAllowedOrigin, URI apiBase) throws IOException {
        this.apiBase = apiBase;
        this.webRoot = webRoot == null ? null : webRoot.toAbsolutePath().normalize();
        this.extraAllowedOrigin = extraAllowedOrigin;
        this.http = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        this.http.setExecutor(Executors.newVirtualThreadPerTaskExecutor());
        this.http.createContext("/local-media/", this::serveMedia);
        this.http.createContext("/api/", this::proxyApi);
        this.http.createContext("/", this::serveStatic);
    }

    public void start() {
        http.start();
    }

    public String origin() {
        return "http://127.0.0.1:" + http.getAddress().getPort();
    }

    public String registerMedia(Path file) {
        String token = UUID.randomUUID().toString();
        media.put(token, file.toAbsolutePath().normalize());
        return token;
    }

    public boolean hasMedia(String token) {
        return token != null && media.containsKey(token);
    }

    /** Fichier associé à un identifiant de média (jamais transmis à React). */
    public Optional<Path> mediaPath(String token) {
        return token == null ? Optional.empty() : Optional.ofNullable(media.get(token));
    }

    public String mediaUrl(String token) {
        return origin() + "/local-media/" + token;
    }

    @Override
    public void close() {
        http.stop(0);
    }

    // ------------------------------------------------------------------ Médias (Range)

    private void serveMedia(HttpExchange ex) throws IOException {
        try (ex) {
            cors(ex);
            if ("OPTIONS".equals(ex.getRequestMethod())) {
                ex.sendResponseHeaders(204, -1);
                return;
            }
            if (!"GET".equals(ex.getRequestMethod()) && !"HEAD".equals(ex.getRequestMethod())) {
                ex.sendResponseHeaders(405, -1);
                return;
            }
            String token = ex.getRequestURI().getPath().substring("/local-media/".length());
            Path file = TOKEN.matcher(token).matches() ? media.get(token) : null;
            if (file == null || !Files.isRegularFile(file)) {
                ex.sendResponseHeaders(404, -1);
                return;
            }
            long size = Files.size(file);
            ex.getResponseHeaders().set("Accept-Ranges", "bytes");
            ex.getResponseHeaders().set("Content-Type", mimeOf(file.getFileName().toString()));
            ex.getResponseHeaders().set("Cache-Control", "no-store");

            Optional<long[]> range = parseRange(ex.getRequestHeaders().getFirst("Range"), size);
            if (ex.getRequestHeaders().containsKey("Range") && range.isEmpty()) {
                ex.getResponseHeaders().set("Content-Range", "bytes */" + size);
                ex.sendResponseHeaders(416, -1);
                return;
            }
            long start = range.map(r -> r[0]).orElse(0L);
            long end = range.map(r -> r[1]).orElse(size - 1);
            long length = end - start + 1;
            boolean head = "HEAD".equals(ex.getRequestMethod());
            if (range.isPresent()) {
                ex.getResponseHeaders().set("Content-Range", "bytes " + start + "-" + end + "/" + size);
                ex.sendResponseHeaders(206, head ? -1 : length);
            } else {
                ex.sendResponseHeaders(200, head ? -1 : length);
            }
            if (head) return;
            try (RandomAccessFile raf = new RandomAccessFile(file.toFile(), "r"); OutputStream out = ex.getResponseBody()) {
                raf.seek(start);
                byte[] buf = new byte[CHUNK];
                long remaining = length;
                while (remaining > 0) {
                    int n = raf.read(buf, 0, (int) Math.min(buf.length, remaining));
                    if (n < 0) break;
                    out.write(buf, 0, n);
                    remaining -= n;
                }
            } catch (IOException clientGone) {
                // Le lecteur annule souvent ses requêtes lors d'un seek : normal.
            }
        }
    }

    /** Analyse « bytes=a-b », « bytes=a- », « bytes=-n ». Une seule plage prise en charge. */
    public static Optional<long[]> parseRange(String header, long size) {
        if (header == null || size <= 0) return Optional.empty();
        Matcher m = RANGE.matcher(header.trim());
        if (!m.matches()) return Optional.empty();
        String a = m.group(1);
        String b = m.group(2);
        long start;
        long end;
        try {
            if (a.isEmpty() && b.isEmpty()) return Optional.empty();
            if (a.isEmpty()) {
                long suffix = Long.parseLong(b);
                if (suffix == 0) return Optional.empty();
                start = Math.max(0, size - suffix);
                end = size - 1;
            } else {
                start = Long.parseLong(a);
                end = b.isEmpty() ? size - 1 : Math.min(Long.parseLong(b), size - 1);
            }
        } catch (NumberFormatException e) {
            return Optional.empty();
        }
        if (start >= size || start > end) return Optional.empty();
        return Optional.of(new long[] {start, end});
    }

    private void cors(HttpExchange ex) {
        String origin = ex.getRequestHeaders().getFirst("Origin");
        if (origin != null && (origin.equals(origin()) || origin.equals(extraAllowedOrigin))) {
            ex.getResponseHeaders().set("Access-Control-Allow-Origin", origin);
            ex.getResponseHeaders().set("Access-Control-Allow-Headers", "Range");
            ex.getResponseHeaders().set("Access-Control-Expose-Headers", "Content-Range, Accept-Ranges, Content-Length");
            ex.getResponseHeaders().set("Vary", "Origin");
        }
    }

    // ------------------------------------------------------------------ Relais API

    /**
     * Relais en flux, sans charger les corps en mémoire : les vidéos (plusieurs Go) sont envoyées au serveur
     * et lues par plages (Range) à travers ce relais.
     */
    private void proxyApi(HttpExchange ex) throws IOException {
        try (ex) {
            URI target = apiBase.resolve(ex.getRequestURI().getRawPath()
                    + (ex.getRequestURI().getRawQuery() == null ? "" : "?" + ex.getRequestURI().getRawQuery()));
            long length = requestLength(ex);
            HttpRequest.BodyPublisher body = length == 0
                    ? HttpRequest.BodyPublishers.noBody()
                    : length > 0
                            ? HttpRequest.BodyPublishers.fromPublisher(HttpRequest.BodyPublishers.ofInputStream(ex::getRequestBody), length)
                            : HttpRequest.BodyPublishers.ofInputStream(ex::getRequestBody);
            // Un envoi volumineux n'obtient sa réponse qu'une fois le fichier entièrement reçu par le serveur.
            Duration timeout = length > LARGE_BODY_BYTES || length < 0 ? Duration.ofHours(6) : Duration.ofSeconds(30);
            HttpRequest.Builder req = HttpRequest.newBuilder(target).timeout(timeout).method(ex.getRequestMethod(), body);
            ex.getRequestHeaders().forEach((name, values) -> {
                if (!HOP_BY_HOP.contains(name.toLowerCase(Locale.ROOT))) values.forEach(v -> req.header(name, v));
            });
            HttpResponse<InputStream> res;
            try {
                res = apiClient.send(req.build(), HttpResponse.BodyHandlers.ofInputStream());
            } catch (IOException e) {
                byte[] problem = ("{\"status\":502,\"code\":\"BACKEND_UNREACHABLE\",\"title\":\"Bad Gateway\","
                        + "\"detail\":\"Le serveur BASKETVERSE est injoignable\"}").getBytes(StandardCharsets.UTF_8);
                ex.getResponseHeaders().set("Content-Type", "application/problem+json");
                ex.sendResponseHeaders(502, problem.length);
                ex.getResponseBody().write(problem);
                return;
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                ex.sendResponseHeaders(503, -1);
                return;
            }
            res.headers().map().forEach((name, values) -> {
                if (!HOP_BY_HOP.contains(name.toLowerCase(Locale.ROOT)) && !name.startsWith(":")) {
                    ex.getResponseHeaders().put(name, List.copyOf(values));
                }
            });
            try (InputStream in = res.body()) {
                boolean noBody = res.statusCode() == 204 || res.statusCode() == 304 || "HEAD".equals(ex.getRequestMethod());
                long declared = res.headers().firstValueAsLong("Content-Length").orElse(-1);
                if (noBody || declared == 0) {
                    ex.sendResponseHeaders(res.statusCode(), -1);
                    return;
                }
                // Longueur connue : transmise telle quelle ; sinon envoi découpé (0)
                ex.sendResponseHeaders(res.statusCode(), declared > 0 ? declared : 0);
                try (OutputStream out = ex.getResponseBody()) {
                    in.transferTo(out);
                } catch (IOException clientGone) {
                    // Le lecteur vidéo abandonne souvent une plage lors d'un déplacement : rien à signaler.
                }
            }
        }
    }

    /** Taille du corps de la requête : Content-Length, 0 sans corps, -1 si envoi découpé. */
    static long requestLength(HttpExchange ex) {
        String cl = ex.getRequestHeaders().getFirst("Content-Length");
        if (cl != null) {
            try {
                return Long.parseLong(cl.trim());
            } catch (NumberFormatException e) {
                return 0;
            }
        }
        return "chunked".equalsIgnoreCase(ex.getRequestHeaders().getFirst("Transfer-Encoding")) ? -1 : 0;
    }

    private static final long LARGE_BODY_BYTES = 8L * 1024 * 1024;

    // ------------------------------------------------------------------ Build web

    private void serveStatic(HttpExchange ex) throws IOException {
        try (ex) {
            if (webRoot == null) {
                byte[] body = "Mode développement : le frontend est servi par Vite.".getBytes(StandardCharsets.UTF_8);
                ex.sendResponseHeaders(404, body.length);
                ex.getResponseBody().write(body);
                return;
            }
            if (!"GET".equals(ex.getRequestMethod()) && !"HEAD".equals(ex.getRequestMethod())) {
                ex.sendResponseHeaders(405, -1);
                return;
            }
            String rel = ex.getRequestURI().getPath();
            if (rel.equals("/") || rel.isEmpty()) rel = "/index.html";
            Path target = webRoot.resolve(rel.substring(1)).normalize();
            if (!target.startsWith(webRoot)) { // traversée de répertoire
                ex.sendResponseHeaders(403, -1);
                return;
            }
            if (!Files.isRegularFile(target)) target = webRoot.resolve("index.html"); // routes de l'application
            String mime = mimeOf(target.getFileName().toString());
            ex.getResponseHeaders().set("Content-Type", mime);
            ex.getResponseHeaders().set("X-Content-Type-Options", "nosniff");
            if (mime.startsWith("text/html")) {
                ex.getResponseHeaders().set("Content-Security-Policy",
                        "default-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; "
                                + "style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src " + connectSources(apiBase) + "; "
                                + "worker-src 'self' blob:; frame-ancestors 'none'");
            }
            long len = Files.size(target);
            ex.sendResponseHeaders(200, "HEAD".equals(ex.getRequestMethod()) ? -1 : len);
            if (!"HEAD".equals(ex.getRequestMethod())) {
                try (InputStream in = Files.newInputStream(target); OutputStream out = ex.getResponseBody()) {
                    in.transferTo(out);
                }
            }
        }
    }

    public static String mimeOf(String name) {
        String n = name.toLowerCase(Locale.ROOT);
        if (n.endsWith(".html")) return "text/html; charset=utf-8";
        if (n.endsWith(".js") || n.endsWith(".mjs")) return "text/javascript; charset=utf-8";
        if (n.endsWith(".css")) return "text/css; charset=utf-8";
        if (n.endsWith(".json") || n.endsWith(".map")) return "application/json";
        if (n.endsWith(".svg")) return "image/svg+xml";
        if (n.endsWith(".png")) return "image/png";
        if (n.endsWith(".jpg") || n.endsWith(".jpeg")) return "image/jpeg";
        if (n.endsWith(".webp")) return "image/webp";
        if (n.endsWith(".woff2")) return "font/woff2";
        if (n.endsWith(".mp4") || n.endsWith(".m4v")) return "video/mp4";
        if (n.endsWith(".webm")) return "video/webm";
        if (n.endsWith(".mov")) return "video/quicktime";
        if (n.endsWith(".mkv")) return "video/x-matroska";
        if (n.endsWith(".mp3")) return "audio/mpeg";
        if (n.endsWith(".wav")) return "audio/wav";
        if (n.endsWith(".pdf")) return "application/pdf";
        return "application/octet-stream";
    }
}
