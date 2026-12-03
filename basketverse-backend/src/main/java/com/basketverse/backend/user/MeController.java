package com.basketverse.backend.user;

import com.basketverse.backend.common.ApiException;
import com.basketverse.backend.common.CurrentUser;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/** GET /api/v1/me — profil de l'utilisateur connecté ; ses équipes via GET /api/v1/teams. */
@RestController
public class MeController {

    public record MeView(UUID id, String email, String displayName, boolean admin) {}

    private final AppUserRepository users;

    public MeController(AppUserRepository users) {
        this.users = users;
    }

    @GetMapping("/api/v1/me")
    @Transactional(readOnly = true)
    public MeView me() {
        AppUser u = users.findById(CurrentUser.get().id()).filter(AppUser::isActive)
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "UNAUTHENTICATED", "Compte inactif"));
        return new MeView(u.getId(), u.getEmail(), u.getDisplayName(), u.isPlatformAdmin());
    }
}
