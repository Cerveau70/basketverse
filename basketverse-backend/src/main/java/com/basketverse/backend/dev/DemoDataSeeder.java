package com.basketverse.backend.dev;

import com.basketverse.backend.player.Player;
import com.basketverse.backend.player.Player.Hand;
import com.basketverse.backend.player.Player.Status;
import com.basketverse.backend.player.PlayerRepository;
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
 * Jeu de données de démonstration (développement et tests uniquement) : une équipe U18,
 * douze joueurs et un compte par rôle du §4. Jamais actif en production (basketverse.demo-data.enabled).
 */
@Component
@Order(2)
@ConditionalOnProperty(name = "basketverse.demo-data.enabled", havingValue = "true")
public class DemoDataSeeder implements ApplicationRunner {

    public static final String TEAM_NAME = "BASKETVERSE Démo";
    private static final Logger LOG = LoggerFactory.getLogger(DemoDataSeeder.class);

    private record Seed(String first, String last, int number, int height, Hand hand, Status status, String main, String second) {}

    private static final List<Seed> ROSTER = List.of(
            new Seed("Kofi", "Mensah", 4, 182, Hand.RIGHT, Status.STARTER, "pg", null),
            new Seed("Yao", "Koffi", 7, 190, Hand.RIGHT, Status.STARTER, "sg", "sf"),
            new Seed("Moussa", "Traoré", 9, 198, Hand.LEFT, Status.STARTER, "sf", "pf"),
            new Seed("Ibrahim", "Diallo", 12, 204, Hand.RIGHT, Status.STARTER, "pf", "c"),
            new Seed("Serge", "Kouassi", 15, 211, Hand.RIGHT, Status.STARTER, "c", null),
            new Seed("Aya", "Bamba", 5, 180, Hand.BOTH, Status.SUBSTITUTE, "pg", "sg"),
            new Seed("Junior", "N'Guessan", 8, 192, Hand.RIGHT, Status.SUBSTITUTE, "sg", null),
            new Seed("Arnaud", "Yapi", 10, 196, Hand.RIGHT, Status.SUBSTITUTE, "sf", null),
            new Seed("Didier", "Zadi", 11, 201, Hand.LEFT, Status.SUBSTITUTE, "pf", null),
            new Seed("Franck", "Gnagne", 14, 208, Hand.RIGHT, Status.UNAVAILABLE, "c", "pf"),
            new Seed("Cédric", "Aka", 6, 186, Hand.RIGHT, Status.SUBSTITUTE, "sg", "pg"),
            new Seed("Olivier", "Tano", 13, 199, Hand.RIGHT, Status.SUBSTITUTE, "sf", "sg"));

    private final AppUserRepository users;
    private final TeamRepository teams;
    private final PlayerRepository players;
    private final MembershipRepository memberships;
    private final SportProfileRepository sports;
    private final PasswordEncoder passwords;
    private final String password;

    public DemoDataSeeder(AppUserRepository users, TeamRepository teams, PlayerRepository players, MembershipRepository memberships,
                          SportProfileRepository sports, PasswordEncoder passwords, @Value("${basketverse.demo-data.password}") String password) {
        this.users = users;
        this.teams = teams;
        this.players = players;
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
        Team team = teams.save(new Team(TEAM_NAME, "U18", "2026-2027", basketball));

        Player linked = null;
        for (Seed s : ROSTER) {
            Player p = new Player(team, s.first(), s.last(), s.number(), s.height(), s.hand(), s.status(), LocalDate.of(2026, 9, 1));
            p.addPosition(s.main(), true);
            if (s.second() != null) p.addPosition(s.second(), false);
            players.save(p);
            if (s.number() == 7) linked = p;
        }

        String hash = passwords.encode(password);
        users.save(new AppUser("admin@basketverse.local", hash, "Administrateur", true));
        member("coach@basketverse.local", "Awa Coulibaly (entraîneure principale)", hash, team, TeamRole.HEAD_COACH, null);
        member("adjoint@basketverse.local", "Paul Brou (entraîneur adjoint)", hash, team, TeamRole.ASSISTANT_COACH, null);
        member("prepa@basketverse.local", "Inès Kra (préparatrice physique)", hash, team, TeamRole.PHYSICAL_TRAINER, null);
        member("joueur@basketverse.local", "Yao Koffi (joueur n° 7)", hash, team, TeamRole.PLAYER, linked.getId());
        users.save(new AppUser("visiteur@basketverse.local", hash, "Visiteur sans équipe", false));

        LOG.info("Données de démonstration créées — comptes admin|coach|adjoint|prepa|joueur|visiteur@basketverse.local, "
                + "mot de passe défini par basketverse.demo-data.password");
    }

    private void member(String email, String name, String hash, Team team, TeamRole role, java.util.UUID playerId) {
        AppUser u = users.save(new AppUser(email, hash, name, false));
        memberships.save(new Membership(u, team, role, playerId));
    }
}
