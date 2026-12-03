package com.basketverse.backend.auth;

import com.basketverse.backend.config.SecurityProperties;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Limitation de débit des connexions (§10) : fenêtre glissante d'échecs par (IP, e-mail) et
 * plafond plus large par IP. Mémoire locale suffisante pour un serveur unique ; à remplacer
 * par un stockage partagé en cas de déploiement multi-instances.
 */
@Component
public class LoginRateLimiter {

    private final Map<String, Deque<Instant>> failures = new ConcurrentHashMap<>();
    private final int maxPerAccount;
    private final int maxPerIp;
    private final long windowMillis;
    private final Clock clock;

    @Autowired // deux constructeurs : celui-ci est utilisé par Spring, l'autre par les tests
    public LoginRateLimiter(SecurityProperties props) {
        this(props.loginRateLimit().maxAttempts(), props.loginRateLimit().window().toMillis(), Clock.systemUTC());
    }

    LoginRateLimiter(int maxPerAccount, long windowMillis, Clock clock) {
        this.maxPerAccount = maxPerAccount;
        this.maxPerIp = maxPerAccount * 10;
        this.windowMillis = windowMillis;
        this.clock = clock;
    }

    public boolean isBlocked(String ip, String email) {
        return count(accountKey(ip, email)) >= maxPerAccount || count(ipKey(ip)) >= maxPerIp;
    }

    public void recordFailure(String ip, String email) {
        Instant now = clock.instant();
        for (String key : new String[] {accountKey(ip, email), ipKey(ip)}) {
            Deque<Instant> q = failures.computeIfAbsent(key, k -> new ArrayDeque<>());
            synchronized (q) {
                q.addLast(now);
            }
        }
    }

    public void recordSuccess(String ip, String email) {
        failures.remove(accountKey(ip, email));
    }

    private int count(String key) {
        Deque<Instant> q = failures.get(key);
        if (q == null) return 0;
        Instant limit = clock.instant().minusMillis(windowMillis);
        synchronized (q) {
            while (!q.isEmpty() && q.peekFirst().isBefore(limit)) q.pollFirst();
            return q.size();
        }
    }

    private static String accountKey(String ip, String email) {
        return "a|" + ip + "|" + (email == null ? "" : email.toLowerCase(Locale.ROOT));
    }

    private static String ipKey(String ip) {
        return "i|" + ip;
    }
}
