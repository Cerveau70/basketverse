package com.basketverse.backend.config;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;

import java.sql.Connection;
import java.sql.DriverManager;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class H2MigrationConfigTest {

    /** Après les migrations, une autre connexion doit pouvoir écrire dans une table munie de contraintes CHECK. */
    @Test
    void constraintsStillWorkOnceMigrationsAreOver() throws Exception {
        String url = "jdbc:h2:mem:" + UUID.randomUUID() + ";MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH;DB_CLOSE_DELAY=-1";
        Flyway flyway = Flyway.configure().dataSource(url, "sa", "").locations("classpath:db/migration").load();
        new H2MigrationConfig().keepMigrationSessionOpen().migrate(flyway);

        try (Connection c = DriverManager.getConnection(url, "sa", ""); var s = c.createStatement()) {
            s.execute("SET REFERENTIAL_INTEGRITY FALSE");
            assertThat(s.executeUpdate("INSERT INTO tactic_usage VALUES (RANDOM_UUID(), RANDOM_UUID(), RANDOM_UUID(), NULL, 'VIEW', NOW())")).isOne();
        }
    }
}
