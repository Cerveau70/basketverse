package com.basketverse.backend.generator;

import com.basketverse.backend.audit.AuditService;
import com.basketverse.backend.common.ApiException;
import com.basketverse.backend.learning.Content;
import com.basketverse.backend.learning.ContentRepository;
import com.basketverse.backend.learning.LearningPath;
import com.basketverse.backend.learning.LearningPathRepository;
import com.basketverse.backend.learning.LearningService;
import com.basketverse.backend.learning.PathStep;
import com.basketverse.backend.sport.SportProfile;
import com.basketverse.backend.sport.SportProfileLoader;
import com.basketverse.backend.sport.SportProfileRepository;
import com.basketverse.backend.storage.FileStorage;
import com.basketverse.backend.team.Team;
import com.basketverse.backend.team.TeamRepository;
import com.basketverse.backend.video.Media;
import com.basketverse.backend.video.MediaRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/**
 * Assistant de génération (F-GEN-04, F-GEN-05) : à partir d'un profil de sport et d'un jeu de contenus,
 * instancie une application dédiée (équipe, parcours) et en exporte le paquet (configuration + contenus + médias).
 * Aucune règle n'est propre à un sport : tout vient du profil.
 */
@Service
public class GeneratorService {

    /** Modules qu'une application générée peut activer (l'interface masque les autres). */
    public static final List<String> MODULES = List.of("effectif", "tactique", "video", "entrainements", "parcours", "systemes", "suivi", "rotations", "matchs");
    public static final String PACKAGE_FORMAT = "basketverse-app-package/1";
    private static final Pattern COLOR = Pattern.compile("^#[0-9a-fA-F]{6}$");

    public record GenerateInput(String name, String sportCode, String teamName, String category, String season, String accentColor,
                                List<String> modules, UUID sourceTeamId, List<UUID> pathIds, boolean starterPath) {}

    public record Generated(GeneratedApp app, Team team, int contents, int paths, List<String> skipped) {}

    private final SportProfileRepository sports;
    private final TeamRepository teams;
    private final ContentRepository contents;
    private final LearningPathRepository paths;
    private final LearningService learning;
    private final MediaRepository media;
    private final FileStorage storage;
    private final GeneratedAppRepository apps;
    private final AuditService audit;
    private final ObjectMapper json;

    public GeneratorService(SportProfileRepository sports, TeamRepository teams, ContentRepository contents, LearningPathRepository paths,
                            LearningService learning, MediaRepository media, FileStorage storage, GeneratedAppRepository apps,
                            AuditService audit, ObjectMapper json) {
        this.sports = sports;
        this.teams = teams;
        this.contents = contents;
        this.paths = paths;
        this.learning = learning;
        this.media = media;
        this.storage = storage;
        this.apps = apps;
        this.audit = audit;
        this.json = json;
    }

    // ------------------------------------------------------------------ Ajout d'un sport (F-GEN-05)

    /** Importe un profil de sport : mêmes contrôles qu'au démarrage, jamais de réécriture d'une version existante. */
    public SportProfile importSport(JsonNode profile, UUID userId) {
        List<String> errors = SportProfileLoader.validate(profile);
        if (!errors.isEmpty()) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "INVALID_SPORT_PROFILE", String.join(" ; ", errors));
        }
        String code = profile.get("code").asText();
        int version = profile.get("version").asInt();
        if (sports.existsByCodeAndVersion(code, version)) {
            throw new ApiException(HttpStatus.CONFLICT, "SPORT_VERSION_EXISTS",
                    "La version " + version + " du sport « " + code + " » existe déjà : incrémentez le numéro de version");
        }
        SportProfile p = sports.save(new SportProfile(code, version, profile.get("name").asText(), json.writeValueAsString(profile)));
        audit.record(userId, "SPORT_IMPORTED", null, code + " v" + version);
        return p;
    }

    // ------------------------------------------------------------------ Génération (F-GEN-04)

    public Generated generate(GenerateInput in, UUID userId) {
        SportProfile profile = sports.findFirstByCodeOrderByVersionDesc(in.sportCode())
                .orElseThrow(() -> invalid("Sport inconnu : " + in.sportCode()));
        String color = in.accentColor() == null ? "#F97316" : in.accentColor();
        if (!COLOR.matcher(color).matches()) throw invalid("Couleur attendue au format #RRGGBB");
        Set<String> modules = new LinkedHashSet<>(in.modules() == null ? MODULES : in.modules());
        if (!MODULES.containsAll(modules)) throw invalid("Module inconnu ; modules possibles : " + MODULES);
        if (modules.isEmpty()) throw invalid("Au moins un module");
        List<UUID> pathIds = in.pathIds() == null ? List.of() : in.pathIds();
        if (!pathIds.isEmpty() && in.sourceTeamId() == null) throw invalid("Équipe source requise pour copier des parcours");
        if (pathIds.isEmpty() && !in.starterPath()) throw invalid("Choisissez des parcours à copier ou le parcours de découverte");

        Instant now = learning.now();
        Team team = teams.save(new Team(in.teamName(), in.category(), in.season(), profile));
        JsonNode sport = json.readTree(profile.getConfig());

        Map<UUID, Content> copied = new HashMap<>();
        List<String> skipped = new ArrayList<>();
        List<UUID> pathOut = new ArrayList<>();
        for (UUID pid : pathIds) {
            LearningPath src = paths.findById(pid).filter(p -> !p.isDeleted() && p.getTeamId().equals(in.sourceTeamId()))
                    .orElseThrow(() -> invalid("Parcours introuvable dans l'équipe source"));
            List<PathStep.Content> steps = new ArrayList<>();
            for (PathStep s : src.getSteps()) {
                Content c = s.getContent();
                if (c.getKind() == Content.Kind.EXERCISE || c.getKind() == Content.Kind.SCHEMA) {
                    // exercices et schémas dépendent du vocabulaire et du terrain du sport d'origine
                    skipped.add(src.getTitle() + " › " + c.getTitle());
                    continue;
                }
                Content copy = copied.computeIfAbsent(c.getId(), k -> copyContent(c, s.effectiveVersion(), team, userId));
                steps.add(new PathStep.Content(null, copy, null, s.getTitle(), s.getMinSeconds()));
            }
            LearningPath p = new LearningPath(team, userId, now);
            p.apply(new LearningPath.Header(src.getTitle(), src.getDescription(), src.getObjective(), true), steps, now);
            paths.save(p);
            pathOut.add(p.getId());
        }
        int created = copied.size();
        if (in.starterPath()) {
            pathOut.add(starterPath(team, sport, userId, now).getId());
            created += 2;
        }

        ObjectNode config = json.createObjectNode();
        config.put("accentColor", color);
        ArrayNode mods = config.putArray("modules");
        modules.forEach(mods::add);
        ArrayNode ps = config.putArray("paths");
        pathOut.forEach(id -> ps.add(id.toString()));
        GeneratedApp app = apps.save(new GeneratedApp(in.name(), profile.getCode(), profile.getVersion(), team.getId(),
                json.writeValueAsString(config), userId, now));
        audit.record(userId, "APP_GENERATED", null, "app=" + app.getId() + " sport=" + profile.getCode());
        return new Generated(app, team, created, pathOut.size(), skipped);
    }

    private Content copyContent(Content c, int version, Team team, UUID userId) {
        ObjectNode body = (ObjectNode) json.readTree(learning.body(c, version));
        if (body.has("mediaId")) {
            Media m = media.findById(UUID.fromString(body.get("mediaId").asText())).orElseThrow();
            String folder = m.getKind() == Media.Kind.VIDEO ? "videos/" + team.getId() : "media/" + team.getId();
            Media copy = media.save(new Media(team, m.getKind(), m.getTitle(), m.getOriginalName(), storage.copy(m.getStoredPath(), folder),
                    m.getContentType(), m.getSizeBytes(), new Media.Probe(m.getDurationMs(), m.getWidth(), m.getHeight(), m.getFps()), userId, learning.now()));
            body.put("mediaId", copy.getId().toString());
            body.remove("annotationId");
        }
        return learning.createContent(team, c.getKind(), c.getTitle(), body, userId);
    }

    /** Parcours de découverte construit uniquement à partir du profil : il prouve qu'aucun code n'est propre au basket. */
    private LearningPath starterPath(Team team, JsonNode sport, UUID userId, Instant now) {
        String name = sport.path("name").asText();
        StringBuilder md = new StringBuilder("# Découvrir le ").append(name.toLowerCase()).append("\n\n");
        if (sport.hasNonNull("description")) md.append(sport.get("description").asText()).append("\n\n");
        md.append("## Les postes\n\n");
        for (JsonNode p : sport.path("positions")) {
            md.append("- **").append(p.path("label").asText()).append("** (").append(p.path("shortLabel").asText(p.path("code").asText())).append(")");
            if (p.hasNonNull("description")) md.append(" : ").append(p.get("description").asText());
            md.append("\n");
        }
        md.append("\n## Ce que l'on évalue\n\n");
        for (JsonNode c : sport.path("skillCategories")) {
            List<String> labels = new ArrayList<>();
            c.path("skills").forEach(s -> labels.add(s.path("label").asText()));
            md.append("- **").append(c.path("label").asText()).append("** : ").append(String.join(", ", labels)).append("\n");
        }
        JsonNode r = sport.path("rating");
        md.append("\nChaque compétence est notée de ").append(r.path("min").asInt()).append(" à ").append(r.path("max").asInt()).append(".\n");
        JsonNode f = sport.path("field");
        JsonNode per = sport.path("periods");
        md.append("\n## Le terrain et la rencontre\n\n").append(f.path("type").asText()).append(" de ")
                .append(f.path("lengthM").asText()).append(" m sur ").append(f.path("widthM").asText()).append(" m ; ")
                .append(per.path("count").asInt()).append(" × ").append(per.path("minutes").asInt()).append(" min (")
                .append(per.path("label").asText()).append(") ; ").append(sport.path("lineupSize").asInt()).append(" joueurs sur le terrain.\n");
        ObjectNode text = json.createObjectNode().put("markdown", md.toString());
        Content intro = learning.createContent(team, Content.Kind.TEXT, "Découvrir le " + name.toLowerCase(), text, userId);

        ObjectNode quiz = json.createObjectNode();
        ArrayNode qs = quiz.putArray("questions");
        int lineup = sport.path("lineupSize").asInt();
        question(qs, "Combien de joueurs chaque équipe aligne-t-elle sur le terrain ?",
                List.of(String.valueOf(lineup), String.valueOf(lineup + 2), String.valueOf(Math.max(1, lineup - 1))), 0,
                "Le profil fixe " + lineup + " joueurs sur le terrain.");
        int periods = per.path("count").asInt();
        question(qs, "En combien de périodes se joue une rencontre ?",
                List.of(String.valueOf(periods + 1), String.valueOf(periods), String.valueOf(periods + 2)), 1,
                periods + " périodes (" + per.path("label").asText() + ") de " + per.path("minutes").asInt() + " minutes.");
        JsonNode first = sport.path("positions").get(0);
        List<String> labels = new ArrayList<>();
        sport.path("positions").forEach(p -> labels.add(p.path("label").asText()));
        List<String> choices = new ArrayList<>(labels.subList(0, Math.min(4, labels.size())));
        if (choices.size() < 2) choices.add("Aucun de ces postes");
        question(qs, "Quel poste porte l'abréviation « " + first.path("shortLabel").asText(first.path("code").asText()) + " » ?",
                choices, 0, first.path("label").asText() + (first.hasNonNull("description") ? " : " + first.get("description").asText() : ""));
        question(qs, "Sur quelle échelle les compétences sont-elles notées ?",
                List.of("de 0 à 100", "de " + r.path("min").asInt() + " à " + r.path("max").asInt(), "de A à E"), 1,
                "L'échelle vient du profil du sport.");
        Content q = learning.createContent(team, Content.Kind.QUIZ, "Quiz : premiers repères", quiz, userId);

        LearningPath p = new LearningPath(team, userId, now);
        p.apply(new LearningPath.Header("Premiers pas en " + name.toLowerCase(), "Parcours de découverte généré à partir du profil du sport.",
                "Connaître les postes, les compétences évaluées et le format des rencontres.", true),
                List.of(new PathStep.Content(null, intro, null, null, 30), new PathStep.Content(null, q, null, null, 0)), now);
        return paths.save(p);
    }

    private static void question(ArrayNode qs, String prompt, List<String> choices, int answer, String explanation) {
        ObjectNode o = qs.addObject();
        o.put("prompt", prompt);
        ArrayNode cs = o.putArray("choices");
        // garde des propositions distinctes même pour des profils atypiques
        Set<String> seen = new HashSet<>();
        int idx = 0;
        int ans = 0;
        for (int i = 0; i < choices.size(); i++) {
            if (seen.add(choices.get(i))) {
                if (i == answer) ans = idx;
                cs.add(choices.get(i));
                idx++;
            }
        }
        o.put("answer", ans);
        o.put("explanation", explanation);
    }

    private static ApiException invalid(String message) {
        return new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "INVALID_GENERATION", message);
    }

    // ------------------------------------------------------------------ Paquet (F-GEN-04)

    /** Paquet ZIP autoportant : manifeste, profil de sport, contenus (dernière version), parcours et médias. */
    public void writePackage(GeneratedApp app, OutputStream out) throws IOException {
        Team team = teams.findById(app.getTeamId()).orElseThrow();
        try (ZipOutputStream zip = new ZipOutputStream(out)) {
            ObjectNode manifest = json.createObjectNode();
            manifest.put("format", PACKAGE_FORMAT);
            manifest.put("id", app.getId().toString());
            manifest.put("name", app.getName());
            manifest.put("sport", app.getSportCode());
            manifest.put("sportVersion", app.getSportVersion());
            manifest.put("team", team.getName());
            manifest.put("generatedAt", app.getCreatedAt().toString());
            manifest.set("config", json.readTree(app.getConfig()));
            ArrayNode files = manifest.putArray("files");

            put(zip, "sport-profile.json", team.getSportProfile().getConfig().getBytes(StandardCharsets.UTF_8));
            files.add("sport-profile.json");
            Set<UUID> mediaIds = new LinkedHashSet<>();
            for (Content c : contents.findForTeam(team.getId())) {
                ObjectNode n = json.createObjectNode();
                n.put("id", c.getId().toString());
                n.put("kind", c.getKind().name());
                n.put("title", c.getTitle());
                n.put("version", c.getCurrentVersion());
                JsonNode body = json.readTree(learning.body(c, c.getCurrentVersion()));
                n.set("body", body);
                if (body.hasNonNull("mediaId")) mediaIds.add(UUID.fromString(body.get("mediaId").asText()));
                String name = "contents/" + c.getId() + ".json";
                put(zip, name, json.writerWithDefaultPrettyPrinter().writeValueAsBytes(n));
                files.add(name);
            }
            for (LearningPath p : paths.findForTeam(team.getId())) {
                ObjectNode n = json.createObjectNode();
                n.put("id", p.getId().toString());
                n.put("title", p.getTitle());
                n.put("description", p.getDescription());
                n.put("objective", p.getObjective());
                ArrayNode steps = n.putArray("steps");
                for (PathStep s : p.getSteps()) {
                    steps.addObject().put("content", s.getContent().getId().toString()).put("version", s.effectiveVersion())
                            .put("title", s.getTitle()).put("minSeconds", s.getMinSeconds());
                }
                String name = "paths/" + p.getId() + ".json";
                put(zip, name, json.writerWithDefaultPrettyPrinter().writeValueAsBytes(n));
                files.add(name);
            }
            for (UUID id : mediaIds) {
                Media m = media.findById(id).orElse(null);
                if (m == null) continue;
                String stored = m.getStoredPath();
                String name = "media/" + id + stored.substring(stored.lastIndexOf('.'));
                zip.putNextEntry(new ZipEntry(name));
                Files.copy(storage.file(stored), zip);
                zip.closeEntry();
                files.add(name);
            }
            put(zip, "manifest.json", json.writerWithDefaultPrettyPrinter().writeValueAsBytes(manifest));
        }
    }

    private static void put(ZipOutputStream zip, String name, byte[] data) throws IOException {
        zip.putNextEntry(new ZipEntry(name));
        zip.write(data);
        zip.closeEntry();
    }
}
