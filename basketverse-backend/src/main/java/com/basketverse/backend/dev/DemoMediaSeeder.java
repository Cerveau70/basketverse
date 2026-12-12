package com.basketverse.backend.dev;

import com.basketverse.backend.player.Player;
import com.basketverse.backend.player.PlayerRepository;
import com.basketverse.backend.storage.FileStorage;
import com.basketverse.backend.team.Team;
import com.basketverse.backend.team.TeamRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

/**
 * Photos officielles des joueurs et logo de l'équipe de démonstration, téléchargés au démarrage dans le stockage local
 * (~/.basketverse) : ils ne font partie ni du dépôt, ni du build, ni de l'application livrée. Ces images appartiennent à
 * leurs ayants droit (NBA, ESPN) ; elles servent aux démonstrations privées en développement et doivent être retirées
 * avant toute diffusion. Désactivé par défaut (basketverse.demo-data.fetch-media), en tâche de fond, sans bloquer le
 * démarrage ; un échec réseau laisse simplement les portraits générés.
 */
@Component
@Order(20)
@ConditionalOnProperty(name = {"basketverse.demo-data.enabled", "basketverse.demo-data.fetch-media"}, havingValue = "true")
public class DemoMediaSeeder implements ApplicationRunner {

    private static final Logger LOG = LoggerFactory.getLogger(DemoMediaSeeder.class);

    private final TeamRepository teams;
    private final PlayerRepository players;
    private final FileStorage storage;
    private final TransactionTemplate tx;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8)).followRedirects(HttpClient.Redirect.NORMAL).build();

    public DemoMediaSeeder(TeamRepository teams, PlayerRepository players, FileStorage storage, TransactionTemplate tx) {
        this.teams = teams;
        this.players = players;
        this.storage = storage;
        this.tx = tx;
    }

    @Override
    public void run(ApplicationArguments args) {
        Thread t = new Thread(this::fetchAll, "demo-media");
        t.setDaemon(true);
        t.start();
    }

    private void fetchAll() {
        Team team = teams.findAll().stream().filter(x -> !x.isDeleted() && DemoDataSeeder.TEAM_NAME.equals(x.getName())).findFirst().orElse(null);
        if (team == null) return;
        DemoTeamData data = DemoTeamData.load();
        int done = 0;
        if (team.getLogoPath() == null && data.team().logo() != null) {
            byte[] logo = download(resized(data.team().logo(), 256, 256));
            if (logo != null) {
                UUID id = team.getId();
                tx.executeWithoutResult(s -> teams.findById(id).ifPresent(tm -> {
                    FileStorage.StoredImage img = storage.saveImage("logos", logo);
                    tm.setLogo(img.path(), img.contentType());
                }));
                done++;
            }
        }
        Map<Integer, Player> byNumber = new HashMap<>();
        for (Player p : players.findByTeamIdAndDeletedAtIsNullOrderByJerseyNumberAsc(team.getId())) {
            if (p.getJerseyNumber() != null && p.getPhotoPath() == null) byNumber.put(p.getJerseyNumber(), p);
        }
        // Téléchargements en parallèle (quelques secondes au total), enregistrements un par un
        Map<UUID, Future<byte[]>> photos = new LinkedHashMap<>();
        try (ExecutorService pool = Executors.newFixedThreadPool(6)) {
            for (DemoTeamData.PlayerInfo info : data.players()) {
                Player p = info.number() == null ? null : byNumber.get(info.number());
                if (p == null || info.headshot() == null) continue;
                photos.put(p.getId(), pool.submit(() -> download(resized(info.headshot(), 520, 380))));
            }
        }
        for (Map.Entry<UUID, Future<byte[]>> entry : photos.entrySet()) {
            byte[] photo = entry.getValue().resultNow();
            if (photo == null) continue;
            UUID id = entry.getKey();
            tx.executeWithoutResult(s -> players.findById(id).ifPresent(pl -> {
                FileStorage.StoredImage img = storage.saveImage("photos", photo);
                pl.setPhoto(img.path(), img.contentType());
            }));
            done++;
        }
        if (done > 0) LOG.info("Démonstration : {} images téléchargées dans le stockage local (usage privé, droits réservés à leurs ayants droit)", done);
    }

    /** Image réduite par le service d'images d'ESPN (moins de 2 Mo) ; adresse d'origine si elle n'est pas sur ce service. */
    static String resized(String url, int w, int h) {
        String prefix = "https://a.espncdn.com";
        if (!url.startsWith(prefix)) return url;
        return prefix + "/combiner/i?img=" + url.substring(prefix.length()) + "&w=" + w + "&h=" + h + "&scale=crop&cquality=80";
    }

    private byte[] download(String url) {
        try {
            HttpRequest req = HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(15)).header("User-Agent", "java-http-client").GET().build();
            HttpResponse<byte[]> res = http.send(req, HttpResponse.BodyHandlers.ofByteArray());
            byte[] body = res.body();
            if (res.statusCode() != 200 || body.length == 0 || body.length > FileStorage.MAX_IMAGE_BYTES) return null;
            return body;
        } catch (Exception e) {
            if (e instanceof InterruptedException) Thread.currentThread().interrupt();
            LOG.debug("Image de démonstration non téléchargée : {}", url, e);
            return null;
        }
    }
}
