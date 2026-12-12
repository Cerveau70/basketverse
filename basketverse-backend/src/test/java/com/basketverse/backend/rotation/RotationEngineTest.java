package com.basketverse.backend.rotation;

import com.basketverse.backend.rotation.RotationAnalysis.Analysis;
import com.basketverse.backend.rotation.RotationModel.Candidate;
import com.basketverse.backend.rotation.RotationModel.Combination;
import com.basketverse.backend.rotation.RotationModel.CombinationType;
import com.basketverse.backend.rotation.RotationModel.Format;
import com.basketverse.backend.rotation.RotationModel.PositionRule;
import com.basketverse.backend.rotation.RotationModel.Settings;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class RotationEngineTest {

    static final Format BASKET = new Format(4, 10, 5, "Quart-temps");
    static final String[][] SQUAD = {
            {"4", "pg"}, {"7", "sg,sf"}, {"9", "sf,pf"}, {"12", "pf,c"}, {"15", "c"}, {"5", "pg,sg"},
            {"8", "sg"}, {"10", "sf"}, {"11", "pf"}, {"14", "c,pf"}, {"6", "sg,pg"}, {"13", "sf,sg"}};

    static List<Candidate> roster(String... unavailable) {
        List<Candidate> out = new ArrayList<>();
        for (String[] s : SQUAD) {
            boolean off = List.of(unavailable).contains(s[0]);
            Set<String> pos = new java.util.LinkedHashSet<>(List.of(s[1].split(",")));
            out.add(new Candidate(UUID.nameUUIDFromBytes(s[0].getBytes()), "#" + s[0], pos, pos.iterator().next(), !off, off ? "Blessure" : null));
        }
        return out;
    }

    static UUID id(String n) { return UUID.nameUUIDFromBytes(n.getBytes()); }

    @Test
    void proposalRespectsAllConstraints() {
        List<Candidate> roster = roster("14");
        Map<UUID, Integer> targets = new LinkedHashMap<>();
        targets.put(id("4"), 30);
        targets.put(id("7"), 28);
        targets.put(id("15"), 24);
        targets.put(id("13"), 8);
        Settings st = new Settings(List.of(id("4"), id("7"), id("9"), id("12"), id("15")), Map.of("pg", List.of(id("5"), id("6"))), targets, 2,
                List.of(new Combination(CombinationType.TOGETHER, List.of(id("4"), id("11"))) ,
                        new Combination(CombinationType.APART, List.of(id("5"), id("6"))),
                        new Combination(CombinationType.TOGETHER, List.of(id("14"), id("15")))),
                List.of(new PositionRule("pg", 1), new PositionRule("c", 1)), 9);
        // #4 et #11 ensemble mais #11 n'est pas titulaire : contradiction avec le cinq → le test retire #11 de la combinaison.
        st = new Settings(st.starters(), st.benchByPosition(), targets, 2,
                List.of(new Combination(CombinationType.TOGETHER, List.of(id("9"), id("12"))),
                        new Combination(CombinationType.APART, List.of(id("5"), id("6"))),
                        new Combination(CombinationType.TOGETHER, List.of(id("14"), id("15")))),
                st.positionRules(), 9);

        RotationEngine.Proposal p = RotationEngine.propose(BASKET, roster, st);
        assertThat(p.blocked()).as(p.conflicts().toString()).isFalse();
        assertThat(p.conflicts()).extracting(RotationModel.Issue::code).contains("COMBINATION_UNAVAILABLE");
        assertThat(p.planned()).hasSize(40);
        assertThat(new HashSet<>(p.planned().get(0))).isEqualTo(new HashSet<>(st.starters()));
        for (List<UUID> l : p.planned()) {
            assertThat(l).hasSize(5).doesNotHaveDuplicates().doesNotContain(id("14"));
            assertThat(l.contains(id("9"))).isEqualTo(l.contains(id("12")));
            assertThat(l.contains(id("5")) && l.contains(id("6"))).isFalse();
        }
        Analysis a = RotationAnalysis.analyze(BASKET, roster, st, p.planned(), null);
        System.out.println("violations " + a.violations());
        a.players().forEach(x -> System.out.println(x.playerId().toString().substring(0, 4) + " " + x.plannedMinutes() + " cible " + x.targetMinutes() + " série " + x.longestStint()));
        System.out.println("changements " + a.planned().size() + " / joueurs remplacés " + a.planned().stream().mapToInt(c -> c.in().size()).sum());
        assertThat(a.violations()).filteredOn(v -> !v.code().equals("TARGET_MISSED")).isEmpty();
        assertThat(a.violations()).isEmpty();
        assertThat(a.players()).allSatisfy(x -> assertThat(x.longestStint()).isLessThanOrEqualTo(9));
        assertThat(a.players().stream().mapToInt(RotationAnalysis.PlayerStat::plannedMinutes).sum()).isEqualTo(200);
        assertThat(a.planned().stream().mapToInt(c -> c.in().size()).sum()).isLessThan(60);
        // Déterminisme
        assertThat(RotationEngine.propose(BASKET, roster, st).planned()).isEqualTo(p.planned());
    }

    @Test
    void impossibleConstraintsAreReported() {
        Settings contradictory = new Settings(List.of(), Map.of(), Map.of(), 2,
                List.of(new Combination(CombinationType.TOGETHER, List.of(id("4"), id("5"))), new Combination(CombinationType.APART, List.of(id("4"), id("5")))),
                List.of(new PositionRule("c", 3)), null);
        RotationEngine.Proposal p = RotationEngine.propose(BASKET, roster("14"), contradictory);
        assertThat(p.blocked()).isTrue();
        assertThat(p.conflicts()).extracting(RotationModel.Issue::code).contains("CONTRADICTORY_COMBINATIONS", "POSITION_UNCOVERED");

        Settings starterOut = new Settings(List.of(id("4"), id("7"), id("9"), id("12"), id("14")), Map.of(), Map.of(), 2, List.of(), List.of(), null);
        assertThat(RotationEngine.propose(BASKET, roster("14"), starterOut).conflicts()).extracting(RotationModel.Issue::code).contains("STARTER_UNAVAILABLE");

        Map<UUID, Integer> tooMuch = new LinkedHashMap<>();
        for (Candidate c : roster()) tooMuch.put(c.id(), 30);
        RotationEngine.Proposal scaled = RotationEngine.propose(BASKET, roster(), new Settings(List.of(), Map.of(), tooMuch, 2, List.of(), List.of(), 6));
        assertThat(scaled.blocked()).isFalse();
        assertThat(scaled.conflicts()).extracting(RotationModel.Issue::code).contains("TARGETS_INCONSISTENT");

        assertThat(RotationEngine.propose(BASKET, roster("4", "5", "6", "7", "8", "9", "10", "11"), Settings.empty()).conflicts())
                .extracting(RotationModel.Issue::code).containsExactly("NOT_ENOUGH_PLAYERS");
    }

    @Test
    void playersNeverTogetherShareTheGame() {
        List<Candidate> roster = roster("14");
        Map<UUID, Integer> targets = new LinkedHashMap<>();
        targets.put(id("4"), 32);
        Settings st = new Settings(List.of(id("4"), id("7"), id("9"), id("12"), id("15")), Map.of(), targets, 2,
                List.of(new Combination(CombinationType.APART, List.of(id("4"), id("6")))), List.of(new PositionRule("c", 1)), 9);
        RotationEngine.Proposal p = RotationEngine.propose(BASKET, roster, st);
        assertThat(p.conflicts()).extracting(RotationModel.Issue::code).contains("APART_TARGETS_ADJUSTED");
        long m4 = p.planned().stream().filter(l -> l.contains(id("4"))).count();
        long m6 = p.planned().stream().filter(l -> l.contains(id("6"))).count();
        assertThat(m4).isBetween(30L, 34L);
        assertThat(m4 + m6).isLessThanOrEqualTo(40);
    }
}
