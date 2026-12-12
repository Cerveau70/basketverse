package com.basketverse.backend.learning;

import com.basketverse.backend.audit.AuditService;
import com.basketverse.backend.common.ApiException;
import com.basketverse.backend.tactic.TacticSystemRepository;
import com.basketverse.backend.team.Team;
import com.basketverse.backend.training.ExerciseRepository;
import com.basketverse.backend.video.Media;
import com.basketverse.backend.video.MediaRepository;
import com.basketverse.backend.video.VideoAnnotationRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Règles des contenus et des parcours (F-GEN-03, 06, 07) : corps validés selon leur nature, versions,
 * correction des quiz et progression calculées par le serveur — jamais par le client.
 */
@Service
public class LearningService {

    /** Score minimal (en %) pour valider une étape de quiz. */
    public static final int QUIZ_PASS_PERCENT = 70;
    /** Temps maximal compté par envoi (secondes) : protège contre un client qui gonflerait le temps passé. */
    public static final int MAX_SECONDS_PER_TICK = 120;

    private final ContentRepository contents;
    private final ContentVersionRepository versions;
    private final PathProgressRepository progress;
    private final MediaRepository media;
    private final VideoAnnotationRepository annotations;
    private final ExerciseRepository exercises;
    private final TacticSystemRepository tactics;
    private final AuditService audit;
    private final ObjectMapper json;
    private final Clock clock = Clock.systemUTC();

    public LearningService(ContentRepository contents, ContentVersionRepository versions, PathProgressRepository progress,
                           MediaRepository media, VideoAnnotationRepository annotations, ExerciseRepository exercises,
                           TacticSystemRepository tactics, AuditService audit, ObjectMapper json) {
        this.contents = contents;
        this.versions = versions;
        this.progress = progress;
        this.media = media;
        this.annotations = annotations;
        this.exercises = exercises;
        this.tactics = tactics;
        this.audit = audit;
        this.json = json;
    }

    public Instant now() { return Instant.now(clock); }

    // ------------------------------------------------------------------ Contenus versionnés (F-GEN-06)

    public Content createContent(Team team, Content.Kind kind, String title, JsonNode body, UUID userId) {
        String normalized = normalize(team, kind, body);
        Content c = new Content(team, kind, title, userId, now());
        int v = c.nextVersion(now());
        c = contents.save(c);
        versions.save(new ContentVersion(c, v, normalized, userId, now()));
        audit.record(userId, "CONTENT_CREATED", null, "content=" + c.getId());
        return c;
    }

    /** Nouveau titre ; nouvelle version seulement si le corps change. */
    public void updateContent(Content c, String title, JsonNode body, UUID userId) {
        c.rename(title, now());
        if (body != null) {
            String normalized = normalize(c.getTeam(), c.getKind(), body);
            String current = body(c, c.getCurrentVersion());
            if (!json.readTree(normalized).equals(json.readTree(current))) {
                versions.save(new ContentVersion(c, c.nextVersion(now()), normalized, userId, now()));
            }
        }
        audit.record(userId, "CONTENT_UPDATED", null, "content=" + c.getId() + " v" + c.getCurrentVersion());
    }

    public String body(Content c, int version) {
        return contents.version(c.getId(), version).map(ContentVersion::getBody)
                .orElseThrow(() -> ApiException.notFound("CONTENT_VERSION_NOT_FOUND"));
    }

    /** Corps validé et réduit aux champs connus selon la nature du contenu. */
    String normalize(Team team, Content.Kind kind, JsonNode b) {
        if (b == null || !b.isObject()) invalid("Corps du contenu attendu (objet JSON)");
        ObjectNode out = json.createObjectNode();
        switch (kind) {
            case TEXT -> {
                String md = text(b, "markdown", 20000, true);
                out.put("markdown", md);
            }
            case VIDEO -> {
                UUID id = mediaOf(team, b, Media.Kind.VIDEO);
                out.put("mediaId", id.toString());
                if (b.hasNonNull("annotationId")) {
                    UUID a = uuid(b, "annotationId");
                    var ann = annotations.findById(a).filter(x -> !x.isDeleted() && x.getMedia().getId().equals(id)).orElse(null);
                    if (ann == null) invalid("Annotation introuvable pour cette vidéo");
                    out.put("annotationId", a.toString());
                }
            }
            case AUDIO -> {
                out.put("mediaId", mediaOf(team, b, Media.Kind.AUDIO).toString());
                String transcript = text(b, "transcript", 5000, false);
                if (transcript != null) out.put("transcript", transcript);
            }
            case IMAGE -> {
                out.put("mediaId", mediaOf(team, b, Media.Kind.IMAGE).toString());
                String caption = text(b, "caption", 500, false);
                if (caption != null) out.put("caption", caption);
            }
            case QUIZ -> {
                JsonNode qs = b.path("questions");
                if (!qs.isArray() || qs.isEmpty() || qs.size() > 30) invalid("Un quiz compte de 1 à 30 questions");
                ArrayNode arr = out.putArray("questions");
                int i = 0;
                for (JsonNode q : qs) {
                    i++;
                    String prompt = text(q, "prompt", 500, true);
                    JsonNode choices = q.path("choices");
                    if (!choices.isArray() || choices.size() < 2 || choices.size() > 6) invalid("Question " + i + " : 2 à 6 réponses proposées");
                    int answer = q.path("answer").asInt(-1);
                    if (answer < 0 || answer >= choices.size()) invalid("Question " + i + " : bonne réponse à désigner parmi les propositions");
                    ObjectNode o = arr.addObject();
                    o.put("prompt", prompt);
                    ArrayNode cs = o.putArray("choices");
                    for (JsonNode c : choices) {
                        String t = c.asText("").trim();
                        if (t.isEmpty() || t.length() > 200) invalid("Question " + i + " : proposition vide ou trop longue");
                        cs.add(t);
                    }
                    o.put("answer", answer);
                    String ex = text(q, "explanation", 500, false);
                    if (ex != null) o.put("explanation", ex);
                }
            }
            case EXERCISE -> {
                UUID id = uuid(b, "exerciseId");
                var e = exercises.findById(id).filter(x -> !x.isDeleted() && x.getTeamId().equals(team.getId())).orElse(null);
                if (e == null) invalid("Exercice introuvable dans la bibliothèque de l'équipe");
                out.put("exerciseId", id.toString());
            }
            case SCHEMA -> {
                UUID id = uuid(b, "tacticSystemId");
                var t = tactics.findById(id).filter(x -> !x.isDeleted() && (x.isLibrary() || team.getId().equals(x.getTeamId()))).orElse(null);
                if (t == null) invalid("Schéma introuvable");
                out.put("tacticSystemId", id.toString());
            }
        }
        return json.writeValueAsString(out);
    }

    private UUID mediaOf(Team team, JsonNode b, Media.Kind kind) {
        UUID id = uuid(b, "mediaId");
        Media m = media.findById(id).filter(x -> !x.isDeleted()).orElse(null);
        if (m == null || m.getKind() != kind || !m.getTeamId().equals(team.getId())) invalid("Média introuvable dans l'équipe (" + kind + ")");
        return id;
    }

    private static UUID uuid(JsonNode b, String field) {
        try {
            return UUID.fromString(b.path(field).asText(""));
        } catch (IllegalArgumentException e) {
            invalid(field + " : identifiant attendu");
            return null;
        }
    }

    private static String text(JsonNode b, String field, int max, boolean required) {
        String v = b.path(field).isTextual() ? b.path(field).asText().trim() : null;
        if (v == null || v.isEmpty()) {
            if (required) invalid(field + " : obligatoire");
            return null;
        }
        if (v.length() > max) invalid(field + " : " + max + " caractères au plus");
        return v;
    }

    static void invalid(String message) {
        throw new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "INVALID_CONTENT", message);
    }

    /** Corps présenté à un joueur : les bonnes réponses du quiz sont retirées. */
    public JsonNode forPlayer(Content.Kind kind, String body) {
        JsonNode n = json.readTree(body);
        if (kind != Content.Kind.QUIZ) return n;
        for (JsonNode q : n.path("questions")) {
            ((ObjectNode) q).remove("answer");
            ((ObjectNode) q).remove("explanation");
        }
        return n;
    }

    // ------------------------------------------------------------------ Progression (F-GEN-07)

    public record QuizResult(int score, int total, boolean passed, List<Integer> answers, List<String> explanations) {}

    PathProgress progressOf(LearningPath path, PathStep step, UUID playerId) {
        return progress.findByStepIdAndPlayerId(step.getId(), playerId)
                .orElseGet(() -> progress.save(new PathProgress(path.getId(), step.getId(), playerId, now())));
    }

    public PathProgress addTime(LearningPath path, PathStep step, UUID playerId, int seconds) {
        PathProgress p = progressOf(path, step, playerId);
        p.addTime(Math.max(0, Math.min(MAX_SECONDS_PER_TICK, seconds)), now());
        return p;
    }

    /** Validation d'une étape sans quiz : le temps minimal fixé par l'entraîneur doit être atteint. */
    public PathProgress complete(LearningPath path, PathStep step, UUID playerId) {
        if (step.getContent().getKind() == Content.Kind.QUIZ) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "QUIZ_REQUIRED", "Cette étape se valide en répondant au quiz");
        }
        PathProgress p = progressOf(path, step, playerId);
        if (p.getSecondsSpent() < step.getMinSeconds()) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "MIN_TIME_NOT_REACHED",
                    "Prenez le temps de suivre cette étape (au moins " + step.getMinSeconds() + " s ; " + p.getSecondsSpent() + " s pour l'instant)");
        }
        p.complete(now());
        return p;
    }

    /** Correction du quiz par le serveur : score, réussite à partir de {@value #QUIZ_PASS_PERCENT} %, corrections. */
    public QuizResult answerQuiz(LearningPath path, PathStep step, UUID playerId, List<Integer> answers) {
        if (step.getContent().getKind() != Content.Kind.QUIZ) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "NOT_A_QUIZ", "Cette étape n'est pas un quiz");
        }
        JsonNode qs = json.readTree(body(step.getContent(), step.effectiveVersion())).path("questions");
        if (answers.size() != qs.size()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "answers : une réponse par question (" + qs.size() + ")");
        }
        int score = 0;
        List<Integer> correct = new java.util.ArrayList<>();
        List<String> explanations = new java.util.ArrayList<>();
        for (int i = 0; i < qs.size(); i++) {
            int good = qs.get(i).path("answer").asInt();
            correct.add(good);
            explanations.add(qs.get(i).path("explanation").asText(null));
            if (answers.get(i) != null && answers.get(i) == good) score++;
        }
        boolean passed = score * 100 >= QUIZ_PASS_PERCENT * qs.size();
        progressOf(path, step, playerId).quiz(score, qs.size(), passed, now());
        return new QuizResult(score, qs.size(), passed, correct, explanations);
    }
}
