package com.basketverse.backend.tactic;

import com.basketverse.backend.audit.AuditService;
import com.basketverse.backend.common.ApiException;
import com.basketverse.backend.team.Team;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Règles du tableau tactique (F-TAC-04 à 06) : cohérence des étapes, versions, duplication. */
@Service
public class TacticService {

    private static final TypeReference<List<TacticScene.Element>> ELEMENTS = new TypeReference<>() {};
    private static final TypeReference<List<TacticScene.Drawing>> DRAWINGS = new TypeReference<>() {};

    private final TacticSystemRepository systems;
    private final AuditService audit;
    private final ObjectMapper json;
    private final Clock clock = Clock.systemUTC();

    public TacticService(TacticSystemRepository systems, AuditService audit, ObjectMapper json) {
        this.systems = systems;
        this.audit = audit;
        this.json = json;
    }

    private Instant now() { return Instant.now(clock); }

    public TacticSystem create(Team team, TacticSystem.Sheet sheet, List<TacticScene.Step> steps, UUID userId) {
        List<TacticStep.Content> contents = contents(steps);
        TacticSystem s = new TacticSystem(team, team.getSportProfile().getCode(), sheet, null, userId, now());
        s.replaceSteps(contents);
        systems.save(s);
        audit.record(userId, "TACTIC_CREATED", null, "system=" + s.getId());
        return s;
    }

    /** Système livré de la bibliothèque d'un sport (sans équipe), importé ou mis à jour au démarrage. */
    public TacticSystem upsertLibrary(TacticSystem existing, String sportCode, String key, int version, TacticSystem.Sheet sheet,
                                      List<TacticScene.Step> steps) {
        List<TacticStep.Content> contents = contents(steps);
        TacticSystem s = existing != null ? existing : new TacticSystem(null, sportCode, sheet, null, null, now());
        s.apply(sheet, now());
        s.replaceSteps(contents);
        s.markLibrary(key, version);
        return systems.save(s);
    }

    /** Mise à jour complète ; {@code expectedVersion} protège contre l'écrasement d'une modification concurrente. */
    public void update(TacticSystem s, int expectedVersion, TacticSystem.Sheet sheet, List<TacticScene.Step> steps, UUID userId) {
        if (s.getVersion() != expectedVersion) {
            throw new ApiException(HttpStatus.CONFLICT, "STALE_VERSION",
                    "Ce système a été modifié entre-temps. Rechargez-le avant d'enregistrer.");
        }
        List<TacticStep.Content> contents = contents(steps);
        s.apply(sheet, now());
        s.replaceSteps(contents);
        audit.record(userId, "TACTIC_UPDATED", null, "system=" + s.getId());
    }

    public TacticSystem duplicate(TacticSystem source, Team target, String name, UUID userId) {
        TacticSystem.Sheet base = source.sheet();
        String copyName = name != null && !name.isBlank() ? name.trim() : truncate(base.name() + " (copie)", 120);
        TacticSystem.Sheet sheet = new TacticSystem.Sheet(copyName, base.category(), base.family(), base.courtMode(), base.objective(),
                base.usageNotes(), base.advantages(), base.disadvantages(), base.vigilance());
        TacticSystem copy = new TacticSystem(target, source.getSportCode(), sheet, source.getId(), userId, now());
        copy.replaceSteps(source.getSteps().stream().map(TacticStep::content).toList());
        systems.save(copy);
        audit.record(userId, "TACTIC_DUPLICATED", null, "system=" + copy.getId() + " source=" + source.getId());
        return copy;
    }

    public void delete(TacticSystem s, UUID userId) {
        s.delete(now());
        audit.record(userId, "TACTIC_DELETED", null, "system=" + s.getId());
    }

    public List<TacticScene.Step> steps(TacticSystem s) {
        return s.getSteps().stream().map(st -> {
            TacticStep.Content c = st.content();
            return new TacticScene.Step(c.label(), c.note(), c.durationMs(), json.readValue(c.elementsJson(), ELEMENTS),
                    json.readValue(c.drawingsJson(), DRAWINGS));
        }).toList();
    }

    public static int totalDurationMs(TacticSystem s) {
        return s.getSteps().stream().mapToInt(st -> st.content().durationMs()).sum();
    }

    private List<TacticStep.Content> contents(List<TacticScene.Step> steps) {
        if (steps.isEmpty() || steps.size() > TacticScene.MAX_STEPS) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "INVALID_SCENE",
                    "Un système compte de 1 à " + TacticScene.MAX_STEPS + " étapes");
        }
        for (int i = 0; i < steps.size(); i++) {
            String problem = TacticScene.check(steps.get(i), i);
            if (problem != null) throw new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "INVALID_SCENE", problem);
        }
        return steps.stream().map(st -> new TacticStep.Content(blankToNull(st.label()), blankToNull(st.note()), st.durationMs(),
                json.writeValueAsString(st.elements()), json.writeValueAsString(st.drawings()))).toList();
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    private static String truncate(String s, int max) {
        return s.length() <= max ? s : s.substring(0, max);
    }
}
