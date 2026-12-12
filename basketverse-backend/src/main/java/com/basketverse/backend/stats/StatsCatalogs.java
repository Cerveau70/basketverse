package com.basketverse.backend.stats;

import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/** Charge le catalogue de statistiques d'un sport depuis le classpath (sport-statistics/{code}.json), avec cache. */
@Service
public class StatsCatalogs {

    private final ObjectMapper json;
    private final Map<String, StatsCatalog> cache = new ConcurrentHashMap<>();

    public StatsCatalogs(ObjectMapper json) {
        this.json = json;
    }

    public StatsCatalog forSport(String sport) {
        return cache.computeIfAbsent(sport, this::load);
    }

    private StatsCatalog load(String sport) {
        ClassPathResource r = new ClassPathResource("sport-statistics/" + sport + ".json");
        if (!r.exists()) return StatsCatalog.empty(sport);
        try (InputStream in = r.getInputStream()) {
            return parse(json.readTree(in));
        } catch (java.io.IOException e) {
            throw new IllegalStateException("Catalogue de statistiques illisible : " + sport, e);
        }
    }

    static StatsCatalog parse(JsonNode n) {
        List<StatsCatalog.Scoring> scoring = new ArrayList<>();
        n.path("scoring").forEach(s -> scoring.add(new StatsCatalog.Scoring(s.path("code").asText(), s.path("label").asText(),
                s.path("short").asText(), s.path("points").asInt(), s.path("fieldGoal").asBoolean(false))));
        JsonNode fg = n.path("fieldGoal");
        StatsCatalog.FieldGoal fieldGoal = fg.isMissingNode() ? null
                : new StatsCatalog.FieldGoal(fg.path("code").asText(), fg.path("label").asText(), fg.path("short").asText());
        List<StatsCatalog.Counter> counters = new ArrayList<>();
        n.path("counters").forEach(c -> counters.add(new StatsCatalog.Counter(c.path("code").asText(), c.path("label").asText(),
                c.path("short").asText(), c.path("lowerIsBetter").asBoolean(false))));
        List<StatsCatalog.Total> totals = new ArrayList<>();
        n.path("totals").forEach(t -> {
            List<String> sum = new ArrayList<>();
            t.path("sum").forEach(x -> sum.add(x.asText()));
            totals.add(new StatsCatalog.Total(t.path("code").asText(), t.path("label").asText(), t.path("short").asText(), sum));
        });
        JsonNode z = n.path("shotZones");
        StatsCatalog.ShotZones zones = z.isMissingNode() ? null : new StatsCatalog.ShotZones(z.path("type").asText(),
                z.path("rimFromBaseline").asDouble(), z.path("radius").asDouble(), z.path("cornerDistance").asDouble(),
                z.path("outside").asText(), z.path("inside").asText());
        List<StatsCatalog.Benchmark> benchmarks = new ArrayList<>();
        n.path("benchmarks").forEach(b -> benchmarks.add(new StatsCatalog.Benchmark(b.path("metric").asText(), b.path("label").asText(),
                b.path("good").asDouble(), b.path("poor").asDouble())));
        return new StatsCatalog(n.path("sport").asText(), n.path("version").asInt(), scoring, fieldGoal, counters, totals, zones, benchmarks);
    }
}
