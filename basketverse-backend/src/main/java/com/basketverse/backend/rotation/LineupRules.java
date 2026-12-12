package com.basketverse.backend.rotation;

import com.basketverse.backend.rotation.RotationModel.Candidate;
import com.basketverse.backend.rotation.RotationModel.Combination;
import com.basketverse.backend.rotation.RotationModel.CombinationType;
import com.basketverse.backend.rotation.RotationModel.PositionRule;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Contraintes qui portent sur une minute : groupes « toujours ensemble » (fusionnés quand ils se recoupent),
 * groupes « jamais ensemble », couverture des postes.
 */
final class LineupRules {

    final List<Set<UUID>> together = new ArrayList<>();
    final List<Set<UUID>> apart = new ArrayList<>();
    final List<PositionRule> positions;
    private final Map<UUID, Candidate> byId;

    LineupRules(Collection<Combination> combinations, List<PositionRule> positions, Map<UUID, Candidate> byId) {
        this.positions = positions;
        this.byId = byId;
        for (Combination c : combinations) {
            if (c.players().size() < 2) continue;
            Set<UUID> set = new LinkedHashSet<>(c.players());
            if (c.type() == CombinationType.APART) {
                apart.add(set);
                continue;
            }
            // Fusion des groupes « ensemble » qui partagent un joueur.
            for (var it = together.iterator(); it.hasNext(); ) {
                Set<UUID> g = it.next();
                if (g.stream().anyMatch(set::contains)) {
                    set.addAll(g);
                    it.remove();
                }
            }
            together.add(set);
        }
    }

    Set<UUID> groupOf(UUID id) {
        for (Set<UUID> g : together) if (g.contains(id)) return g;
        return Set.of(id);
    }

    boolean holds(Candidate c, String position) {
        return c.positions().contains(position);
    }

    /** Première règle violée par ce cinq (null s'il est valide). */
    String violation(Collection<UUID> lineup) {
        Set<UUID> on = lineup instanceof Set<UUID> s ? s : new java.util.HashSet<>(lineup);
        for (Set<UUID> g : together) {
            long in = g.stream().filter(on::contains).count();
            if (in != 0 && in != g.size()) return "TOGETHER";
        }
        for (Set<UUID> g : apart) {
            if (g.stream().filter(on::contains).count() > 1) return "APART";
        }
        for (PositionRule r : positions) {
            long n = on.stream().map(byId::get).filter(c -> c != null && holds(c, r.position())).count();
            if (n < r.min()) return "POSITION";
        }
        return null;
    }

    Map<String, Long> positionCounts(Collection<UUID> lineup) {
        Map<String, Long> out = new HashMap<>();
        for (PositionRule r : positions) {
            out.put(r.position(), lineup.stream().map(byId::get).filter(c -> c != null && holds(c, r.position())).count());
        }
        return out;
    }
}
