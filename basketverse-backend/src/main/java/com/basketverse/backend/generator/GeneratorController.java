package com.basketverse.backend.generator;

import com.basketverse.backend.common.ApiException;
import com.basketverse.backend.common.CurrentUser;
import com.basketverse.backend.sport.SportProfile;
import com.basketverse.backend.team.TeamRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.core.io.InputStreamResource;
import org.springframework.core.io.Resource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.text.Normalizer;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Assistant de génération d'applications et ajout de sports (F-GEN-04, F-GEN-05) — réservé à l'administrateur (§4). */
@RestController
public class GeneratorController {

    public record SportCreated(String code, int version, String name) {}

    public record GenerateRequest(@NotBlank @Size(max = 80) String name, @NotBlank String sportCode, @NotBlank @Size(max = 120) String teamName,
                                  @Size(max = 60) String category, @Size(max = 20) String season, String accentColor,
                                  List<String> modules, UUID sourceTeamId, @Size(max = 20) List<UUID> pathIds, boolean starterPath) {}

    public record AppView(UUID id, String name, String sportCode, int sportVersion, UUID teamId, String teamName, JsonNode config,
                          Instant createdAt) {}

    public record GenerateResult(AppView app, int contents, int paths, List<String> skipped) {}

    public record Options(List<String> modules, String packageFormat) {}

    private final GeneratorService service;
    private final GeneratedAppRepository apps;
    private final TeamRepository teams;
    private final ObjectMapper json;

    public GeneratorController(GeneratorService service, GeneratedAppRepository apps, TeamRepository teams, ObjectMapper json) {
        this.service = service;
        this.apps = apps;
        this.teams = teams;
        this.json = json;
    }

    @PostMapping("/api/v1/sports")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public SportCreated importSport(@RequestBody JsonNode profile) {
        CurrentUser me = admin();
        SportProfile p = service.importSport(profile, me.id());
        return new SportCreated(p.getCode(), p.getVersion(), p.getName());
    }

    @GetMapping("/api/v1/generator/options")
    public Options options() {
        admin();
        return new Options(GeneratorService.MODULES, GeneratorService.PACKAGE_FORMAT);
    }

    @GetMapping("/api/v1/generated-apps")
    @Transactional(readOnly = true)
    public List<AppView> list() {
        admin();
        return apps.findAllByOrderByCreatedAtDesc().stream().map(this::view).toList();
    }

    @PostMapping("/api/v1/generated-apps")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public GenerateResult generate(@Valid @RequestBody GenerateRequest b) {
        CurrentUser me = admin();
        GeneratorService.Generated g = service.generate(new GeneratorService.GenerateInput(b.name().trim(), b.sportCode(), b.teamName().trim(),
                b.category(), b.season(), b.accentColor(), b.modules(), b.sourceTeamId(), b.pathIds(), b.starterPath()), me.id());
        return new GenerateResult(view(g.app()), g.contents(), g.paths(), g.skipped());
    }

    @GetMapping("/api/v1/generated-apps/{id}/package")
    @Transactional(readOnly = true)
    public ResponseEntity<Resource> download(@PathVariable UUID id) throws IOException {
        admin();
        GeneratedApp app = apps.findById(id).orElseThrow(() -> ApiException.notFound("APP_NOT_FOUND"));
        String file = slug(app.getName()) + ".bvapp.zip";
        // paquet écrit dans un fichier temporaire pendant la transaction (médias compris, sans tout charger en mémoire),
        // puis envoyé en flux ; le fichier disparaît à la fermeture du flux
        Path tmp = Files.createTempFile("bvapp-", ".zip");
        try (OutputStream out = Files.newOutputStream(tmp)) {
            service.writePackage(app, out);
        } catch (IOException | RuntimeException e) {
            Files.deleteIfExists(tmp);
            throw e;
        }
        InputStream in = new FilterInputStream(Files.newInputStream(tmp)) {
            @Override
            public void close() throws IOException {
                super.close();
                Files.deleteIfExists(tmp);
            }
        };
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + file + "\"")
                .contentType(MediaType.parseMediaType("application/zip"))
                .contentLength(Files.size(tmp))
                .body(new InputStreamResource(in));
    }

    private AppView view(GeneratedApp a) {
        String team = teams.findById(a.getTeamId()).map(t -> t.getName()).orElse("?");
        return new AppView(a.getId(), a.getName(), a.getSportCode(), a.getSportVersion(), a.getTeamId(), team, json.readTree(a.getConfig()), a.getCreatedAt());
    }

    private static CurrentUser admin() {
        CurrentUser me = CurrentUser.get();
        if (!me.admin()) throw ApiException.forbidden("ADMIN_ONLY");
        return me;
    }

    static String slug(String s) {
        String n = Normalizer.normalize(s, Normalizer.Form.NFD).replaceAll("\\p{M}", "").toLowerCase().replaceAll("[^a-z0-9]+", "-").replaceAll("(^-|-$)", "");
        return n.isEmpty() ? "application" : n;
    }
}
