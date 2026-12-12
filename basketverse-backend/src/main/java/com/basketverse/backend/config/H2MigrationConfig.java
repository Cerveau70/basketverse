package com.basketverse.backend.config;

import org.flywaydb.core.Flyway;
import org.springframework.boot.flyway.autoconfigure.FlywayMigrationStrategy;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.datasource.AbstractDataSource;

import javax.sql.DataSource;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * Migrations sur H2 : la connexion qui crée les tables reste ouverte aussi longtemps que le serveur.
 *
 * <p>H2 (2.4) évalue une contrainte CHECK avec la session qui l'a créée. Dès que cette session est fermée (le pool
 * renouvelle ses connexions au bout d'une demi-heure), tout enregistrement dans une table concernée échoue avec
 * « La base de données a été fermée », jusqu'au redémarrage. Cela ne touche que le premier lancement sur une base neuve.
 */
@Configuration
@Profile("h2")
public class H2MigrationConfig {

    @Bean
    FlywayMigrationStrategy keepMigrationSessionOpen() {
        return flyway -> {
            String url;
            String user;
            try (Connection c = flyway.getConfiguration().getDataSource().getConnection()) {
                url = c.getMetaData().getURL();
                user = c.getMetaData().getUserName();
            } catch (SQLException e) {
                throw new IllegalStateException("Base H2 inaccessible pour les migrations", e);
            }
            Flyway.configure().configuration(flyway.getConfiguration()).dataSource(new OpenDataSource(url, user)).load().migrate();
        };
    }

    /** Source de connexions dont {@code close()} ne fait que rendre la connexion à un état neutre. */
    static final class OpenDataSource extends AbstractDataSource implements DataSource {
        /** Références gardées pour toute la durée du processus. */
        private static final List<Connection> OPEN = new CopyOnWriteArrayList<>();
        private final String url;
        private final String user;

        OpenDataSource(String url, String user) {
            this.url = url;
            this.user = user;
        }

        @Override
        public Connection getConnection() throws SQLException {
            return getConnection(user, "");
        }

        @Override
        public Connection getConnection(String username, String password) throws SQLException {
            Connection real = DriverManager.getConnection(url, username, password);
            OPEN.add(real);
            return (Connection) Proxy.newProxyInstance(getClass().getClassLoader(), new Class<?>[]{Connection.class}, (proxy, method, args) -> {
                if ("close".equals(method.getName())) {
                    if (!real.getAutoCommit()) {
                        real.rollback();
                        real.setAutoCommit(true);
                    }
                    return null;
                }
                try {
                    return method.invoke(real, args);
                } catch (InvocationTargetException e) {
                    throw e.getCause();
                }
            });
        }
    }
}
