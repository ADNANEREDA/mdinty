package ma.mdinty.backend_core.controller;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import ma.mdinty.backend_core.entity.Proposal;
import ma.mdinty.backend_core.repository.ProposalRepository;
import ma.mdinty.backend_core.service.ProposalRankingService;
import ma.mdinty.backend_core.service.ProposalRankingService.RankedProposalView;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/proposals")
@CrossOrigin(origins = "http://localhost:4200")
public class ProposalController {

    private final ProposalRepository proposalRepository;
    private final ProposalRankingService proposalRankingService;
    private final ObjectMapper objectMapper = new ObjectMapper();

    public ProposalController(
            ProposalRepository proposalRepository,
            ProposalRankingService proposalRankingService
    ) {
        this.proposalRepository = proposalRepository;
        this.proposalRankingService = proposalRankingService;
    }

    @GetMapping
    public List<Proposal> getAllProposals() {
        return proposalRepository.findAllByOrderByCreatedAtDesc();
    }

    @GetMapping("/ranked")
    public List<RankedProposalView> getRankedProposals() {
        return proposalRankingService.getRankedProposals();
    }

    @PostMapping
    public ResponseEntity<Proposal> createProposal(@RequestBody Map<String, Object> payload) {
        Proposal proposal = new Proposal();
        proposal.setTitle(asString(payload.get("title")));
        proposal.setTheme(asString(payload.get("theme")));
        proposal.setAddress(asString(payload.get("address")));
        proposal.setLatitude(asDouble(payload.get("latitude")));
        proposal.setLongitude(asDouble(payload.get("longitude")));
        proposal.setDescription(asString(payload.get("description")));

        String authorName = asString(payload.get("authorName"));
        proposal.setAuthorName(authorName != null && !authorName.isBlank() ? authorName : "Citoyen Fès");

        Long userId = asLong(payload.get("userId"));
        proposal.setUserId(userId);
        proposal.setStatus("EN_EXAMEN");
        proposal.setTargetHolidayId(asString(payload.get("targetHolidayId")));
        proposal.setEstimatedCostMad(asDouble(payload.get("estimatedCostMad")));
        proposal.setTargetAudience(asString(payload.get("targetAudience")));
        proposal.setEstimatedParticipants(asInteger(payload.get("estimatedParticipants")));

        Object logisticsObj = payload.get("logisticsNeeds");
        if (logisticsObj instanceof List<?> list && !list.isEmpty()) {
            try {
                proposal.setLogisticsNeedsJson(objectMapper.writeValueAsString(list));
            } catch (JsonProcessingException ignored) {
            }
        } else if (payload.get("logisticsNeedsJson") != null) {
            proposal.setLogisticsNeedsJson(asString(payload.get("logisticsNeedsJson")));
        }

        if (userId != null) {
            proposal.getVoterIds().add(userId);
            proposal.setVotes(1);
        } else {
            Integer votes = asInteger(payload.get("votes"));
            proposal.setVotes(votes != null ? votes : 1);
        }

        return ResponseEntity.ok(proposalRepository.save(proposal));
    }

    @PutMapping("/{id}/vote")
    public ResponseEntity<Proposal> toggleVote(
            @PathVariable Long id,
            @RequestParam(value = "userId", required = false) Long userId
    ) {
        return proposalRepository.findById(id)
                .map(proposal -> {
                    if (userId != null) {
                        if (proposal.getVoterIds().contains(userId)) {
                            proposal.getVoterIds().remove(userId);
                        } else {
                            proposal.getVoterIds().add(userId);
                        }
                        proposal.setVotes(proposal.getVoterIds().size());
                    } else {
                        int current = proposal.getVotes() != null ? proposal.getVotes() : 0;
                        proposal.setVotes(current + 1);
                    }
                    return ResponseEntity.ok(proposalRepository.save(proposal));
                })
                .orElse(ResponseEntity.notFound().build());
    }

    @PutMapping("/{id}/status")
    public ResponseEntity<Proposal> updateProposalStatus(
            @PathVariable Long id,
            @RequestBody Map<String, Object> body
    ) {
        String newStatus = asString(body.get("status"));
        if (newStatus == null || newStatus.isBlank()) {
            return ResponseEntity.badRequest().build();
        }
        String reviewer = asString(body.get("reviewedBy"));
        String reason = asString(body.get("reason"));

        return proposalRepository.findById(id)
                .map(proposal -> {
                    proposal.setStatus(newStatus.trim().toUpperCase());
                    if (reviewer != null && !reviewer.isBlank()) {
                        proposal.setReviewedBy(reviewer.trim());
                        proposal.setReviewedAt(LocalDateTime.now());
                    }
                    if (reason != null && !reason.isBlank()) {
                        proposal.setHumanOverrideReason(reason.trim());
                        proposal.setHumanOverride(true);
                    }
                    return ResponseEntity.ok(proposalRepository.save(proposal));
                })
                .orElse(ResponseEntity.notFound().build());
    }

    @PutMapping("/{id}/routing")
    public ResponseEntity<Proposal> updateProposalRouting(
            @PathVariable Long id,
            @RequestBody Map<String, Object> body
    ) {
        String queue = asString(body.get("routingQueue"));
        if (queue == null || queue.isBlank()) {
            return ResponseEntity.badRequest().build();
        }
        return applyHumanOverride(id, queue.trim().toUpperCase(), asDouble(body.get("manualScore")),
                asString(body.get("reason")), asString(body.get("reviewedBy")));
    }

    @PutMapping("/{id}/override")
    public ResponseEntity<Proposal> overrideAiDecision(
            @PathVariable Long id,
            @RequestBody Map<String, Object> body
    ) {
        String queue = asString(body.get("routingQueue"));
        Double manualScore = asDouble(body.get("manualScore"));
        String reason = asString(body.get("reason"));
        String reviewedBy = asString(body.get("reviewedBy"));

        if ((queue == null || queue.isBlank()) && manualScore == null) {
            return ResponseEntity.badRequest().build();
        }
        return applyHumanOverride(
                id,
                queue != null && !queue.isBlank() ? queue.trim().toUpperCase() : null,
                manualScore,
                reason,
                reviewedBy
        );
    }

    private ResponseEntity<Proposal> applyHumanOverride(
            Long id,
            String queue,
            Double manualScore,
            String reason,
            String reviewedBy
    ) {
        return proposalRepository.findById(id)
                .map(proposal -> {
                    if (queue != null) {
                        proposal.setManualRoutingQueue(queue);
                    }
                    if (manualScore != null) {
                        proposal.setManualScore(Math.max(0.0, Math.min(100.0, manualScore)));
                    }
                    proposal.setHumanOverride(true);
                    if (reason != null && !reason.isBlank()) {
                        proposal.setHumanOverrideReason(reason.trim());
                    }
                    proposal.setReviewedBy(
                            (reviewedBy != null && !reviewedBy.isBlank()) ? reviewedBy.trim() : "Chef de Service"
                    );
                    proposal.setReviewedAt(LocalDateTime.now());
                    return ResponseEntity.ok(proposalRepository.save(proposal));
                })
                .orElse(ResponseEntity.notFound().build());
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteProposal(@PathVariable Long id) {
        if (!proposalRepository.existsById(id)) {
            return ResponseEntity.notFound().build();
        }
        proposalRepository.deleteById(id);
        return ResponseEntity.noContent().build();
    }

    private String asString(Object v) {
        return v != null ? String.valueOf(v) : null;
    }

    private Double asDouble(Object v) {
        if (v == null) return null;
        if (v instanceof Number n) return n.doubleValue();
        try {
            return Double.parseDouble(String.valueOf(v).trim());
        } catch (Exception e) {
            return null;
        }
    }

    private Integer asInteger(Object v) {
        if (v == null) return null;
        if (v instanceof Number n) return n.intValue();
        try {
            return Integer.parseInt(String.valueOf(v).trim());
        } catch (Exception e) {
            return null;
        }
    }

    private Long asLong(Object v) {
        if (v == null) return null;
        if (v instanceof Number n) return n.longValue();
        try {
            return Long.parseLong(String.valueOf(v).trim());
        } catch (Exception e) {
            return null;
        }
    }
}