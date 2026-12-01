package ma.mdinty.backend_core.service;

import ma.mdinty.backend_core.entity.AuditLog;
import ma.mdinty.backend_core.entity.BlogPost;
import ma.mdinty.backend_core.entity.Incident;
import ma.mdinty.backend_core.entity.Proposal;
import ma.mdinty.backend_core.entity.Role;
import ma.mdinty.backend_core.entity.User;
import ma.mdinty.backend_core.repository.AuditLogRepository;
import ma.mdinty.backend_core.repository.BlogPostRepository;
import ma.mdinty.backend_core.repository.IncidentRepository;
import ma.mdinty.backend_core.repository.ProposalRepository;
import ma.mdinty.backend_core.repository.UserRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.RestTemplate;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.stream.Collectors;

@Service
@Transactional
public class AdminService {

    private final UserRepository userRepository;
    private final IncidentRepository incidentRepository;
    private final ProposalRepository proposalRepository;
    private final BlogPostRepository blogPostRepository;
    private final AuditLogRepository auditLogRepository;
    private final PasswordEncoder passwordEncoder;
    private final RestTemplate restTemplate = new RestTemplate();

    @Value("${mdinty.ai.service-url:http://localhost:8000}")
    private String aiServiceUrl;

    public AdminService(
            UserRepository userRepository,
            IncidentRepository incidentRepository,
            ProposalRepository proposalRepository,
            BlogPostRepository blogPostRepository,
            AuditLogRepository auditLogRepository,
            PasswordEncoder passwordEncoder
    ) {
        this.userRepository = userRepository;
        this.incidentRepository = incidentRepository;
        this.proposalRepository = proposalRepository;
        this.blogPostRepository = blogPostRepository;
        this.auditLogRepository = auditLogRepository;
        this.passwordEncoder = passwordEncoder;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getOverview(int slaHoursThreshold) {
        List<User> users = userRepository.findAll();
        List<Incident> incidents = incidentRepository.findAllByOrderByCreatedAtDesc();
        List<Proposal> proposals = proposalRepository.findAllByOrderByCreatedAtDesc();

        long totalCitizens = users.stream().filter(u -> u.getRole() == Role.CITOYEN).count();
        long totalStaff = users.stream().filter(u -> u.getRole() != Role.CITOYEN).count();
        long disabledUsers = users.stream().filter(u -> Boolean.FALSE.equals(u.getEnabled())).count();

        long openIncidents = incidents.stream()
                .filter(i -> !"RESOLU".equalsIgnoreCase(i.getStatus()) && !"CLOTURE".equalsIgnoreCase(i.getStatus()))
                .count();
        long resolvedIncidents = incidents.size() - openIncidents;

        long approvedProposals = proposals.stream()
                .filter(p -> "APPROUVEE".equalsIgnoreCase(p.getStatus()) || "PLANIFIEE".equalsIgnoreCase(p.getStatus()))
                .count();

        double totalFieldCostMad = incidents.stream()
                .mapToDouble(i -> i.getActualCostMad() != null ? i.getActualCostMad() : 0.0)
                .sum();

        double committedProposalBudgetMad = proposals.stream()
                .filter(p -> "APPROUVEE".equalsIgnoreCase(p.getStatus()) || "PLANIFIEE".equalsIgnoreCase(p.getStatus()))
                .mapToDouble(p -> p.getEstimatedCostMad() != null ? p.getEstimatedCostMad() : 0.0)
                .sum();

        Map<String, Long> incidentsByCategory = incidents.stream()
                .collect(Collectors.groupingBy(
                        i -> i.getCategory() != null ? i.getCategory() : "Autre",
                        Collectors.counting()
                ));

        Map<String, Double> fieldCostByCategory = incidents.stream()
                .collect(Collectors.groupingBy(
                        i -> i.getCategory() != null ? i.getCategory() : "Autre",
                        Collectors.summingDouble(i -> i.getActualCostMad() != null ? i.getActualCostMad() : 0.0)
                ));

        LocalDateTime now = LocalDateTime.now();
        List<Map<String, Object>> slaAlerts = new ArrayList<>();
        for (Incident i : incidents) {
            boolean isOpen = !"RESOLU".equalsIgnoreCase(i.getStatus()) && !"CLOTURE".equalsIgnoreCase(i.getStatus());
            if (isOpen && i.getCreatedAt() != null && Duration.between(i.getCreatedAt(), now).toHours() >= slaHoursThreshold) {
                long hoursOpen = Duration.between(i.getCreatedAt(), now).toHours();
                Map<String, Object> item = new LinkedHashMap<>();
                item.put("id", i.getId());
                item.put("title", i.getTitle());
                item.put("category", i.getCategory());
                item.put("status", i.getStatus());
                item.put("address", i.getAddress());
                item.put("aiSeverity", i.getAiSeverity());
                item.put("priorityScore", i.getPriorityScore());
                item.put("assignedTeam", i.getAssignedTeam());
                item.put("hoursOpen", hoursOpen);
                slaAlerts.add(item);
            }
        }

        Map<String, Object> kpis = new LinkedHashMap<>();
        kpis.put("totalCitizens", totalCitizens);
        kpis.put("totalStaff", totalStaff);
        kpis.put("disabledUsers", disabledUsers);
        kpis.put("totalIncidents", incidents.size());
        kpis.put("openIncidents", openIncidents);
        kpis.put("resolvedIncidents", resolvedIncidents);
        kpis.put("totalProposals", proposals.size());
        kpis.put("approvedProposals", approvedProposals);
        kpis.put("totalFieldCostMad", totalFieldCostMad);
        kpis.put("committedProposalBudgetMad", committedProposalBudgetMad);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("kpis", kpis);
        result.put("incidentsByCategory", incidentsByCategory);
        result.put("fieldCostByCategory", fieldCostByCategory);
        result.put("slaAlerts", slaAlerts);
        return result;
    }

    public Incident escalateOrReassignIncident(Long incidentId, String category, String assignedTeam, String status, String aiSeverity, String actorEmail) {
        Incident incident = incidentRepository.findById(incidentId)
                .orElseThrow(() -> new NoSuchElementException("Incident introuvable : " + incidentId));

        if (category != null && !category.isBlank()) {
            incident.setCategory(category.trim());
        }
        if (assignedTeam != null) {
            incident.setAssignedTeam(assignedTeam.isBlank() ? null : assignedTeam.trim());
            if (!assignedTeam.isBlank() && incident.getAssignedAt() == null) {
                incident.setAssignedAt(LocalDateTime.now());
            }
        }
        if (status != null && !status.isBlank()) {
            incident.setStatus(status.trim());
            if ("RESOLU".equalsIgnoreCase(status.trim()) && incident.getResolvedAt() == null) {
                incident.setResolvedAt(LocalDateTime.now());
            }
        }
        if (aiSeverity != null && !aiSeverity.isBlank()) {
            incident.setAiSeverity(aiSeverity.trim());
        }

        Incident saved = incidentRepository.save(incident);
        logAction(
                "INCIDENT_ESCALATED",
                "INCIDENT",
                String.valueOf(saved.getId()),
                "Mise a jour admin de l'incident #" + saved.getId() + " (statut=" + saved.getStatus() + ", equipe=" + saved.getAssignedTeam() + ")",
                actorEmail
        );
        return saved;
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> getAllUsers() {
        List<User> users = new ArrayList<>(userRepository.findAll());
        users.sort((a, b) -> {
            Long idA = a.getId();
            Long idB = b.getId();
            if (idA == null && idB == null) return 0;
            if (idA == null) return 1;
            if (idB == null) return -1;
            return Long.compare(idA, idB);
        });
        List<Map<String, Object>> result = new ArrayList<>();
        for (User u : users) {
            result.add(toSafeUserMap(u));
        }
        return result;
    }

    public Map<String, Object> createUser(Map<String, Object> payload, String actorEmail) {
        String email = stringVal(payload.get("email")).toLowerCase(Locale.ROOT);
        if (email.isBlank()) {
            throw new IllegalArgumentException("L'email est obligatoire.");
        }
        if (userRepository.existsByEmail(email)) {
            throw new IllegalStateException("Cet email est deja utilise.");
        }

        User user = new User();
        user.setNom(stringVal(payload.get("nom")));
        user.setPrenom(stringVal(payload.get("prenom")));
        user.setEmail(email);
        user.setTelephone(stringVal(payload.get("telephone")));
        String rawPassword = stringVal(payload.get("password"));
        user.setPassword(passwordEncoder.encode(rawPassword.isBlank() ? "Mdinty@2026" : rawPassword));

        String roleStr = stringVal(payload.get("role"));
        user.setRole(roleStr.isBlank() ? Role.CITOYEN : Role.valueOf(roleStr.toUpperCase(Locale.ROOT)));

        String serviceName = stringVal(payload.get("serviceName"));
        user.setServiceName(serviceName.isBlank() ? null : serviceName.trim());
        user.setEnabled(true);

        User saved = userRepository.save(user);
        logAction(
                "USER_CREATED",
                "USER",
                String.valueOf(saved.getId()),
                "Creation du compte " + saved.getEmail() + " avec le role " + saved.getRole().name(),
                actorEmail
        );
        return toSafeUserMap(saved);
    }

    public Map<String, Object> updateUserRoleAndService(Long userId, String roleStr, String serviceName, String actorEmail) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new NoSuchElementException("Utilisateur introuvable : " + userId));

        if (roleStr != null && !roleStr.isBlank()) {
            user.setRole(Role.valueOf(roleStr.trim().toUpperCase(Locale.ROOT)));
        }
        if (serviceName != null) {
            user.setServiceName(serviceName.isBlank() ? null : serviceName.trim());
        }

        User saved = userRepository.save(user);
        logAction(
                "ROLE_UPDATED",
                "USER",
                String.valueOf(saved.getId()),
                "Role/service mis a jour pour " + saved.getEmail() + " -> role=" + saved.getRole().name() + ", service=" + saved.getServiceName(),
                actorEmail
        );
        return toSafeUserMap(saved);
    }

    public Map<String, Object> toggleUserEnabled(Long userId, String actorEmail) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new NoSuchElementException("Utilisateur introuvable : " + userId));

        boolean nextState = !Boolean.TRUE.equals(user.getEnabled());
        user.setEnabled(nextState);
        User saved = userRepository.save(user);

        logAction(
                "USER_STATUS_TOGGLED",
                "USER",
                String.valueOf(saved.getId()),
                "Compte " + saved.getEmail() + (nextState ? " active" : " desactive"),
                actorEmail
        );
        return toSafeUserMap(saved);
    }

    @Transactional(readOnly = true)
    public List<Proposal> getAllProposals() {
        return proposalRepository.findAllByOrderByCreatedAtDesc();
    }

    public BlogPost publishProposalToBlog(Long proposalId, String actorEmail) {
        Proposal proposal = proposalRepository.findById(proposalId)
                .orElseThrow(() -> new NoSuchElementException("Proposition introuvable : " + proposalId));

        BlogPost post = new BlogPost();
        post.setTitle("Projet Citoyen : " + proposal.getTitle());
        post.setSummary("Initiative citoyenne portee par " + proposal.getAuthorName() + " (" + proposal.getTheme() + ").");
        post.setContent(proposal.getDescription() + "\n\nLieu : " + proposal.getAddress()
                + (proposal.getEstimatedCostMad() != null ? "\nBudget estime : " + proposal.getEstimatedCostMad() + " MAD" : ""));
        post.setCategory("PROJET_CITOYEN");
        post.setDistrict(proposal.getAddress());
        post.setStatus("PUBLIE");
        post.setAuthorName(actorEmail != null && !actorEmail.isBlank() ? actorEmail : "Administration Mdinty");
        post.setPublishedAt(LocalDateTime.now());

        BlogPost saved = blogPostRepository.save(post);
        logAction(
                "PROPOSAL_PUBLISHED_BLOG",
                "BLOG_POST",
                String.valueOf(saved.getId()),
                "Publication de la proposition #" + proposalId + " sur le blog",
                actorEmail
        );
        return saved;
    }

    @Transactional(readOnly = true)
    public List<BlogPost> getAllBlogPosts() {
        return blogPostRepository.findAllByOrderByCreatedAtDesc();
    }

    @Transactional(readOnly = true)
    public List<BlogPost> getPublishedBlogPosts() {
        return blogPostRepository.findByStatusOrderByPublishedAtDesc("PUBLIE");
    }

    public BlogPost createBlogPost(BlogPost post, String actorEmail) {
        if (post.getStatus() == null || post.getStatus().isBlank()) {
            post.setStatus("BROUILLON");
        }
        if ("PUBLIE".equalsIgnoreCase(post.getStatus()) && post.getPublishedAt() == null) {
            post.setPublishedAt(LocalDateTime.now());
        }
        if (post.getAuthorName() == null || post.getAuthorName().isBlank()) {
            post.setAuthorName(actorEmail != null && !actorEmail.isBlank() ? actorEmail : "Administration Mdinty");
        }
        BlogPost saved = blogPostRepository.save(post);
        logAction("BLOG_CREATED", "BLOG_POST", String.valueOf(saved.getId()), "Article cree : " + saved.getTitle(), actorEmail);
        return saved;
    }

    public BlogPost updateBlogPost(Long id, BlogPost updated, String actorEmail) {
        BlogPost existing = blogPostRepository.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Article introuvable : " + id));

        if (updated.getTitle() != null) existing.setTitle(updated.getTitle());
        if (updated.getSummary() != null) existing.setSummary(updated.getSummary());
        if (updated.getContent() != null) existing.setContent(updated.getContent());
        if (updated.getCategory() != null) existing.setCategory(updated.getCategory());
        if (updated.getDistrict() != null) existing.setDistrict(updated.getDistrict());
        if (updated.getImageUrl() != null) existing.setImageUrl(updated.getImageUrl());
        if (updated.getStatus() != null) {
            existing.setStatus(updated.getStatus());
            if ("PUBLIE".equalsIgnoreCase(updated.getStatus()) && existing.getPublishedAt() == null) {
                existing.setPublishedAt(LocalDateTime.now());
            }
        }

        BlogPost saved = blogPostRepository.save(existing);
        logAction("BLOG_UPDATED", "BLOG_POST", String.valueOf(saved.getId()), "Article mis a jour : " + saved.getTitle(), actorEmail);
        return saved;
    }

    public void deleteBlogPost(Long id, String actorEmail) {
        if (!blogPostRepository.existsById(id)) {
            throw new NoSuchElementException("Article introuvable : " + id);
        }
        blogPostRepository.deleteById(id);
        logAction("BLOG_DELETED", "BLOG_POST", String.valueOf(id), "Article supprime #" + id, actorEmail);
    }

    public Map<String, Object> getSystemAndRagStatus() {
        boolean aiReachable = false;
        Object aiHealthPayload = null;
        Object ragRulesFromAi = null;

        try {
            ResponseEntity<Map<String, Object>> healthResp = restTemplate.exchange(
                    aiServiceUrl + "/health",
                    HttpMethod.GET,
                    null,
                    new ParameterizedTypeReference<Map<String, Object>>() {}
            );
            aiReachable = healthResp.getStatusCode().is2xxSuccessful();
            aiHealthPayload = healthResp.getBody();
        } catch (Exception ignored) {
            aiReachable = false;
        }

        try {
            ResponseEntity<Object> rulesResp = restTemplate.getForEntity(aiServiceUrl + "/rag/rules", Object.class);
            if (rulesResp.getStatusCode().is2xxSuccessful() && rulesResp.getBody() != null) {
                ragRulesFromAi = rulesResp.getBody();
            }
        } catch (Exception ignored) {
        }

        List<Map<String, Object>> fallbackRules = new ArrayList<>();
        fallbackRules.add(Map.of(
                "documentId", "FES-REG-01",
                "title", "Plafond budgetaire initiatives citoyennes de quartier",
                "category", "BUDGET",
                "maxBudgetMad", 150000,
                "readOnlySource", "AI_SERVICE_V1"
        ));
        fallbackRules.add(Map.of(
                "documentId", "FES-REG-02",
                "title", "Accessibilite et securite des espaces publics a Fes",
                "category", "INFRASTRUCTURE",
                "maxBudgetMad", 300000,
                "readOnlySource", "AI_SERVICE_V1"
        ));
        fallbackRules.add(Map.of(
                "documentId", "FES-REG-03",
                "title", "Preservation du patrimoine et zones sensibles (Medina)",
                "category", "PATRIMOINE",
                "maxBudgetMad", 250000,
                "readOnlySource", "AI_SERVICE_V1"
        ));

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("backendStatus", "UP");
        response.put("aiServiceUrl", aiServiceUrl);
        response.put("aiServiceReachable", aiReachable);
        response.put("aiHealth", aiHealthPayload);
        response.put("ragRulesReadOnly", ragRulesFromAi != null ? ragRulesFromAi : fallbackRules);
        response.put("auditLogs", auditLogRepository.findTop50ByOrderByCreatedAtDesc());
        return response;
    }

    private void logAction(String action, String targetType, String targetId, String details, String actorEmail) {
        String actor = (actorEmail != null && !actorEmail.isBlank()) ? actorEmail : "admin@mdinty.ma";
        auditLogRepository.save(new AuditLog(action, targetType, targetId, details, actor));
    }

    private Map<String, Object> toSafeUserMap(User u) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", u.getId());
        map.put("nom", u.getNom());
        map.put("prenom", u.getPrenom());
        map.put("email", u.getEmail());
        map.put("telephone", u.getTelephone());
        map.put("role", u.getRole() != null ? u.getRole().name() : "CITOYEN");
        map.put("serviceName", u.getServiceName());
        map.put("enabled", Boolean.TRUE.equals(u.getEnabled()));
        map.put("createdAt", u.getCreatedAt());
        return map;
    }

    private String stringVal(Object obj) {
        return obj == null ? "" : String.valueOf(obj).trim();
    }
}