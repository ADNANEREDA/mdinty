package ma.mdinty.backend_core.controller;

import io.jsonwebtoken.Claims;
import ma.mdinty.backend_core.config.JwtService;
import ma.mdinty.backend_core.entity.BlogPost;
import ma.mdinty.backend_core.entity.Incident;
import ma.mdinty.backend_core.entity.Proposal;
import ma.mdinty.backend_core.service.AdminService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;

@RestController
@CrossOrigin(origins = "http://localhost:4200")
public class AdminController {

    private final AdminService adminService;
    private final JwtService jwtService;

    public AdminController(AdminService adminService, JwtService jwtService) {
        this.adminService = adminService;
        this.jwtService = jwtService;
    }

    // --- ENDPOINT PUBLIC BLOG (POUR LA PAGE VITRINE /BLOG) ---
    @GetMapping("/api/blog")
    public ResponseEntity<List<BlogPost>> getPublicBlogPosts() {
        return ResponseEntity.ok(adminService.getPublishedBlogPosts());
    }

    // --- VUE D'ENSEMBLE & SLA ---
    @GetMapping("/api/admin/overview")
    public ResponseEntity<?> getOverview(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @RequestParam(defaultValue = "48") int slaHours
    ) {
        ResponseEntity<?> forbidden = checkAdminIfTokenPresent(authHeader);
        if (forbidden != null) return forbidden;
        return ResponseEntity.ok(adminService.getOverview(slaHours));
    }

    @PutMapping("/api/admin/incidents/{id}/escalate")
    public ResponseEntity<?> escalateIncident(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @PathVariable Long id,
            @RequestBody Map<String, String> body
    ) {
        ResponseEntity<?> forbidden = checkAdminIfTokenPresent(authHeader);
        if (forbidden != null) return forbidden;
        try {
            Incident updated = adminService.escalateOrReassignIncident(
                    id,
                    body.get("category"),
                    body.get("assignedTeam"),
                    body.get("status"),
                    body.get("aiSeverity"),
                    extractActorEmail(authHeader)
            );
            return ResponseEntity.ok(updated);
        } catch (NoSuchElementException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", e.getMessage()));
        }
    }

    // --- GESTION DES UTILISATEURS & ROLES ---
    @GetMapping("/api/admin/users")
    public ResponseEntity<?> getUsers(@RequestHeader(value = "Authorization", required = false) String authHeader) {
        ResponseEntity<?> forbidden = checkAdminIfTokenPresent(authHeader);
        if (forbidden != null) return forbidden;
        return ResponseEntity.ok(adminService.getAllUsers());
    }

    @PostMapping("/api/admin/users")
    public ResponseEntity<?> createUser(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @RequestBody Map<String, Object> payload
    ) {
        ResponseEntity<?> forbidden = checkAdminIfTokenPresent(authHeader);
        if (forbidden != null) return forbidden;
        try {
            Map<String, Object> created = adminService.createUser(payload, extractActorEmail(authHeader));
            return ResponseEntity.status(HttpStatus.CREATED).body(created);
        } catch (IllegalArgumentException | IllegalStateException e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("message", e.getMessage()));
        }
    }

    @PutMapping("/api/admin/users/{id}/role")
    public ResponseEntity<?> updateUserRole(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @PathVariable Long id,
            @RequestBody Map<String, String> payload
    ) {
        ResponseEntity<?> forbidden = checkAdminIfTokenPresent(authHeader);
        if (forbidden != null) return forbidden;
        try {
            Map<String, Object> updated = adminService.updateUserRoleAndService(
                    id,
                    payload.get("role"),
                    payload.get("serviceName"),
                    extractActorEmail(authHeader)
            );
            return ResponseEntity.ok(updated);
        } catch (NoSuchElementException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", e.getMessage()));
        }
    }

    @PatchMapping("/api/admin/users/{id}/toggle-enabled")
    public ResponseEntity<?> toggleUserEnabled(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @PathVariable Long id
    ) {
        ResponseEntity<?> forbidden = checkAdminIfTokenPresent(authHeader);
        if (forbidden != null) return forbidden;
        try {
            Map<String, Object> updated = adminService.toggleUserEnabled(id, extractActorEmail(authHeader));
            return ResponseEntity.ok(updated);
        } catch (NoSuchElementException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", e.getMessage()));
        }
    }

    // --- PROPOSITIONS & PUBLICATION BLOG ---
    @GetMapping("/api/admin/proposals")
    public ResponseEntity<?> getProposals(@RequestHeader(value = "Authorization", required = false) String authHeader) {
        ResponseEntity<?> forbidden = checkAdminIfTokenPresent(authHeader);
        if (forbidden != null) return forbidden;
        List<Proposal> list = adminService.getAllProposals();
        return ResponseEntity.ok(list);
    }

    @PostMapping("/api/admin/proposals/{id}/publish-blog")
    public ResponseEntity<?> publishProposalToBlog(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @PathVariable Long id
    ) {
        ResponseEntity<?> forbidden = checkAdminIfTokenPresent(authHeader);
        if (forbidden != null) return forbidden;
        try {
            BlogPost post = adminService.publishProposalToBlog(id, extractActorEmail(authHeader));
            return ResponseEntity.status(HttpStatus.CREATED).body(post);
        } catch (NoSuchElementException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", e.getMessage()));
        }
    }

    // --- BLOG / ACTUALITES (ADMIN CRUD) ---
    @GetMapping("/api/admin/blog")
    public ResponseEntity<?> getAllBlogPosts(@RequestHeader(value = "Authorization", required = false) String authHeader) {
        ResponseEntity<?> forbidden = checkAdminIfTokenPresent(authHeader);
        if (forbidden != null) return forbidden;
        return ResponseEntity.ok(adminService.getAllBlogPosts());
    }

    @PostMapping("/api/admin/blog")
    public ResponseEntity<?> createBlogPost(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @RequestBody BlogPost post
    ) {
        ResponseEntity<?> forbidden = checkAdminIfTokenPresent(authHeader);
        if (forbidden != null) return forbidden;
        BlogPost created = adminService.createBlogPost(post, extractActorEmail(authHeader));
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PutMapping("/api/admin/blog/{id}")
    public ResponseEntity<?> updateBlogPost(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @PathVariable Long id,
            @RequestBody BlogPost post
    ) {
        ResponseEntity<?> forbidden = checkAdminIfTokenPresent(authHeader);
        if (forbidden != null) return forbidden;
        try {
            return ResponseEntity.ok(adminService.updateBlogPost(id, post, extractActorEmail(authHeader)));
        } catch (NoSuchElementException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", e.getMessage()));
        }
    }

    @DeleteMapping("/api/admin/blog/{id}")
    public ResponseEntity<?> deleteBlogPost(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @PathVariable Long id
    ) {
        ResponseEntity<?> forbidden = checkAdminIfTokenPresent(authHeader);
        if (forbidden != null) return forbidden;
        try {
            adminService.deleteBlogPost(id, extractActorEmail(authHeader));
            return ResponseEntity.noContent().build();
        } catch (NoSuchElementException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", e.getMessage()));
        }
    }

    // --- SANTE SYSTEME, REGLES RAG (LECTURE SEULE V1) & AUDIT ---
    @GetMapping("/api/admin/system")
    public ResponseEntity<?> getSystemStatus(@RequestHeader(value = "Authorization", required = false) String authHeader) {
        ResponseEntity<?> forbidden = checkAdminIfTokenPresent(authHeader);
        if (forbidden != null) return forbidden;
        return ResponseEntity.ok(adminService.getSystemAndRagStatus());
    }

    private ResponseEntity<?> checkAdminIfTokenPresent(String authHeader) {
        if (authHeader == null || !authHeader.startsWith("Bearer ")) {
            return null;
        }
        try {
            String token = authHeader.substring(7).trim();
            Claims claims = jwtService.extractClaims(token);
            String role = String.valueOf(claims.get("role"));
            if (!"ADMIN".equalsIgnoreCase(role)) {
                return ResponseEntity.status(HttpStatus.FORBIDDEN)
                        .body(Map.of("message", "Acces reserve au role ADMIN."));
            }
            return null;
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("message", "Token JWT invalide ou expire."));
        }
    }

    private String extractActorEmail(String authHeader) {
        if (authHeader != null && authHeader.startsWith("Bearer ")) {
            try {
                return jwtService.extractClaims(authHeader.substring(7).trim()).getSubject();
            } catch (Exception ignored) {
            }
        }
        return "admin@mdinty.ma";
    }
}