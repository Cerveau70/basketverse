package com.basketverse.backend.dev;

import com.basketverse.backend.player.Player;
import com.basketverse.backend.player.Player.Status;
import com.basketverse.backend.player.PlayerRepository;
import com.basketverse.backend.player.PlayerUnavailability;
import com.basketverse.backend.player.PlayerUnavailabilityRepository;
import com.basketverse.backend.sport.SportProfile;
import com.basketverse.backend.sport.SportProfileRepository;
import com.basketverse.backend.team.Membership;
import com.basketverse.backend.team.MembershipRepository;
import com.basketverse.backend.team.Team;
import com.basketverse.backend.team.TeamRepository;
import com.basketverse.backend.team.TeamRole;
import com.basketverse.backend.user.AppUser;
import com.basketverse.backend.user.AppUserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.annotation.Order;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;

/**
 * Jeu de données de démonstration (développement et tests uniquement) : les Golden State Warriors, saison 2026-2027,
 * effectif réel et blessures en cours ({@link DemoTeamData}), et un compte par rôle du §4.
 * Jamais actif en production (basketverse.demo-data.enabled).
 */
@Component
@Order(2)
@ConditionalOnProperty(name = "basketverse.demo-data.enabled", havingValue = "true")
public class DemoDataSeeder implements ApplicationRunner {

    public static final String TEAM_NAME = "Golden State Warriors";
    /** Joueur rattaché au compte joueur de démonstration : Stephen Curry (n° 30). */
    public static final int LINKED_NUMBER = 30;
    private static final Logger LOG = LoggerFactory.getLogger(DemoDataSeeder.class);

    private final AppUserRepository users;
    private final TeamRepository teams;
    private final PlayerRepository players;
    private final PlayerUnavailabilityRepository unavailabilities;
    private final MembershipRepository memberships;
    private final SportProfileRepository sports;
    private final PasswordEncoder passwords;
    private final String password;

    public DemoDataSeeder(AppUserRepository users, TeamRepository teams, PlayerRepository players,
                          PlayerUnavailabilityRepository unavailabilities, MembershipRepository memberships,
                          SportProfileRepository sports, PasswordEncoder passwords, @Value("${basketverse.demo-data.password}") String password) {
        this.users = users;
        this.teams = teams;
        this.players = players;
        this.unavailabilities = unavailabilities;
        this.memberships = memberships;
        this.sports = sports;
        this.passwords = passwords;
        this.password = password;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (users.count() > 0) return;
        SportProfile basketball = sports.findFirstByCodeOrderByVersionDesc("basketball")
                .orElseThrow(() -> new IllegalStateException("Profil basketball absent"));
        DemoTeamData data = DemoTeamData.load();
        Team team = teams.save(new Team(TEAM_NAME, "NBA", "2026-2027", basketball));
        List<String> starters = data.lastStarters();
        LocalDate seasonStart = LocalDate.of(2026, 10, 1);

        Player linked = null;
        for (DemoTeamData.PlayerInfo s : data.players()) {
            boolean out = s.injury() != null && "Out".equalsIgnoreCase(s.injury().status());
            Status status = starters.contains(s.espnId()) ? Status.STARTER : Status.SUBSTITUTE;
            Player p = new Player(team, s.firstName(), s.lastName(), s.number(), s.heightCm(), null, status, seasonStart);
            String[] pos = DemoTeamData.positions(s);
            p.addPosition(pos[0], true);
            p.addPosition(pos[1], false);
            players.save(p);
            if (s.number() != null && s.number() == LINKED_NUMBER) linked = p;
            // Blessures en cours (F-EFF-04) : un joueur déclaré « absent » est indisponible jusqu'à nouvel ordre
            if (out) {
                LocalDate since = s.injury().date() != null ? LocalDate.parse(s.injury().date()) : LocalDate.now();
                unavailabilities.save(new PlayerUnavailability(p, PlayerUnavailability.Reason.INJURY, "Blessure, absent jusqu'à nouvel ordre",
                        since, null, null));
            }
        }
        if (linked == null) throw new IllegalStateException("Joueur n° " + LINKED_NUMBER + " absent de l'effectif de démonstration");

        String hash = passwords.encode(password);
        users.save(new AppUser("admin@basketverse.local", hash, "Administrateur", true));
        member("coach@basketverse.local", "Awa Coulibaly (entraîneure principale)", hash, team, TeamRole.HEAD_COACH, null);
        member("adjoint@basketverse.local", "Paul Brou (entraîneur adjoint)", hash, team, TeamRole.ASSISTANT_COACH, null);
        member("prepa@basketverse.local", "Inès Kra (préparatrice physique)", hash, team, TeamRole.PHYSICAL_TRAINER, null);
        member("joueur@basketverse.local", linked.getFirstName() + " " + linked.getLastName() + " (joueur n° " + LINKED_NUMBER + ")", hash, team, TeamRole.PLAYER, linked.getId());
        users.save(new AppUser("visiteur@basketverse.local", hash, "Visiteur sans équipe", false));

        LOG.info("Données de démonstration créées ({}) : comptes admin|coach|adjoint|prepa|joueur|visiteur@basketverse.local, "
                + "mot de passe défini par basketverse.demo-data.password", TEAM_NAME);
    }

    private void member(String email, String name, String hash, Team team, TeamRole role, java.util.UUID playerId) {
        AppUser u = users.save(new AppUser(email, hash, name, false));
        memberships.save(new Membership(u, team, role, playerId));
    }
}
