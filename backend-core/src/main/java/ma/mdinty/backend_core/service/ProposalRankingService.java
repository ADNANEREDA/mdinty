package ma.mdinty.backend_core.service;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import ma.mdinty.backend_core.entity.Proposal;
import ma.mdinty.backend_core.repository.ProposalRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Service
public class ProposalRankingService {

    private final ProposalRepository proposalRepository;
    private final RestTemplate restTemplate;
    private final ObjectMapper objectMapper = new ObjectMapper();
    private final String aiServiceUrl;

    public ProposalRankingService(
            ProposalRepository proposalRepository,
            @Value("${mdinty.ai.service-url:http://localhost:8001}") String aiServiceUrl
    ) {
        this.proposalRepository = proposalRepository;
        this.restTemplate = new RestTemplate();
        this.aiServiceUrl = aiServiceUrl;
    }

    public List<RankedProposalView> getRankedProposals() {
        List<Proposal> allProposals = proposalRepository.findAllByOrderByCreatedAtDesc();
        if (allProposals.isEmpty()) {
            return List.of();
        }

        List<AiProposalRequestItem> aiItems = new ArrayList<>();
        for (Proposal p : allProposals) {
            AiProposalRequestItem item = new AiProposalRequestItem();
            item.proposalId = p.getId();
            item.title = p.getTitle();
            item.description = p.getDescription();
            item.theme = p.getTheme();
            item.address = p.getAddress() != null ? p.getAddress() : "";
            item.latitude = p.getLatitude();
            item.longitude = p.getLongitude();
            item.votes = p.getVotes() != null ? p.getVotes() : 1;
            item.targetHolidayId = p.getTargetHolidayId();
            item.estimatedCostMad = p.getEstimatedCostMad();
            item.targetAudience = p.getTargetAudience();
            item.estimatedParticipants = p.getEstimatedParticipants();
            item.logisticsNeeds = parseLogisticsNeeds(p.getLogisticsNeedsJson());
            aiItems.add(item);
        }

        Map<Long, AiEvaluatedProposalItem> evalById = callEvaluateEndpoint(aiItems);

        List<RankedProposalView> enriched = new ArrayList<>();
        for (Proposal p : allProposals) {
            RankedProposalView view = new RankedProposalView();
            view.id = p.getId();
            view.title = p.getTitle();
            view.theme = p.getTheme();
            view.address = p.getAddress();
            view.latitude = p.getLatitude();
            view.longitude = p.getLongitude();
            view.description = p.getDescription();
            view.authorName = p.getAuthorName();
            view.userId = p.getUserId();
            view.votes = p.getVotes() != null ? p.getVotes() : 1;
            view.status = p.getStatus();
            view.voterIds = p.getVoterIds();
            view.createdAt = p.getCreatedAt();
            view.targetHolidayId = p.getTargetHolidayId();
            view.estimatedCostMad = p.getEstimatedCostMad();
            view.targetAudience = p.getTargetAudience();
            view.estimatedParticipants = p.getEstimatedParticipants();
            view.logisticsNeeds = parseLogisticsNeeds(p.getLogisticsNeedsJson());

            // Métadonnées de décision humaine (Human-in-the-Loop)
            view.humanOverride = Boolean.TRUE.equals(p.getHumanOverride());
            view.humanOverrideReason = p.getHumanOverrideReason();
            view.reviewedBy = p.getReviewedBy();
            view.reviewedAt = p.getReviewedAt();
            view.manualScore = p.getManualScore();

            AiEvaluatedProposalItem eval = evalById.get(p.getId());
            boolean dirtyAudit = false;

            if (eval != null) {
                String computedQueue = eval.routingQueue != null ? eval.routingQueue : "ELIGIBLE";
                String effectiveQueue = (p.getManualRoutingQueue() != null && !p.getManualRoutingQueue().isBlank())
                        ? p.getManualRoutingQueue().trim().toUpperCase()
                        : computedQueue;

                view.routingQueue = effectiveQueue;
                view.eligibilityStatus = eval.eligibilityStatus;
                view.spamReason = eval.spamReason;
                view.detectedLanguage = eval.detectedLanguage;
                view.matchedHolidayId = eval.matchedHolidayId;
                view.matchedHolidayName = eval.matchedHolidayName;
                if (eval.estimatedCostMad != null) {
                    view.estimatedCostMad = eval.estimatedCostMad;
                }
                view.extractedData = eval.extractedData;
                view.scores = eval.scores;

                Double effectiveScore = (p.getManualScore() != null) ? p.getManualScore() : eval.finalScore;
                view.ragScore = effectiveScore;

                view.similarProposals = eval.similarProposals;
                view.strengths = eval.strengths;
                view.risks = eval.risks;
                view.missingInformation = eval.missingInformation;
                view.evidence = eval.evidence;
                view.ragReason = eval.ragReason;
                view.modelVersion = eval.modelVersion;

                if (eval.finalScore != null && !eval.finalScore.equals(p.getLastAiScore())) {
                    p.setLastAiScore(eval.finalScore);
                    dirtyAudit = true;
                }
                if (eval.eligibilityStatus != null && !eval.eligibilityStatus.equals(p.getLastComplianceStatus())) {
                    p.setLastComplianceStatus(eval.eligibilityStatus);
                    dirtyAudit = true;
                }
                if (eval.modelVersion != null && !eval.modelVersion.equals(p.getLastAiModelVersion())) {
                    p.setLastAiModelVersion(eval.modelVersion);
                    dirtyAudit = true;
                }
            } else {
                String fallbackQueue = (p.getManualRoutingQueue() != null && !p.getManualRoutingQueue().isBlank())
                        ? p.getManualRoutingQueue().trim().toUpperCase()
                        : "ELIGIBLE";
                view.routingQueue = fallbackQueue;
                view.ragScore = p.getManualScore() != null ? p.getManualScore() : p.getLastAiScore();
                view.eligibilityStatus = p.getLastComplianceStatus();
                view.modelVersion = p.getLastAiModelVersion();
            }

            if (dirtyAudit) {
                try {
                    proposalRepository.save(p);
                } catch (Exception ignored) {
                }
            }

            enriched.add(view);
        }

        enriched.sort(
                Comparator.comparing((RankedProposalView r) -> "SPAM".equalsIgnoreCase(r.routingQueue))
                        .thenComparing((RankedProposalView r) -> r.ragScore != null ? r.ragScore : -1.0, Comparator.reverseOrder())
                        .thenComparing((RankedProposalView r) -> r.votes != null ? r.votes : 0, Comparator.reverseOrder())
        );

        int rank = 1;
        for (RankedProposalView item : enriched) {
            if (!"SPAM".equalsIgnoreCase(item.routingQueue)) {
                item.rank = rank++;
            } else {
                item.rank = null;
            }
        }

        return enriched;
    }

    private List<String> parseLogisticsNeeds(String json) {
        if (json == null || json.isBlank()) {
            return List.of();
        }
        try {
            return objectMapper.readValue(json, new TypeReference<List<String>>() {});
        } catch (Exception e) {
            return List.of();
        }
    }

    private Map<Long, AiEvaluatedProposalItem> callEvaluateEndpoint(List<AiProposalRequestItem> aiItems) {
        Map<Long, AiEvaluatedProposalItem> map = new HashMap<>();
        try {
            String url = aiServiceUrl + "/api/v1/evaluate-proposals";
            AiBatchRequest reqBody = new AiBatchRequest();
            reqBody.proposals = aiItems;

            ResponseEntity<AiBatchResponse> resp = restTemplate.exchange(
                    url,
                    HttpMethod.POST,
                    new HttpEntity<>(reqBody),
                    AiBatchResponse.class
            );

            AiBatchResponse body = resp.getBody();
            if (body != null && body.evaluatedProposals != null) {
                for (AiEvaluatedProposalItem item : body.evaluatedProposals) {
                    if (item.proposalId != null) {
                        map.put(item.proposalId, item);
                    }
                }
            }
        } catch (Exception ignored) {
            // Fallback silencieux si FastAPI est indisponible
        }
        return map;
    }

    public static class AiProposalRequestItem {
        @JsonProperty("proposal_id")
        public Long proposalId;
        public String title;
        public String description;
        public String theme;
        public String address;
        public Double latitude;
        public Double longitude;
        public Integer votes;
        @JsonProperty("target_holiday_id")
        public String targetHolidayId;
        @JsonProperty("estimated_cost_mad")
        public Double estimatedCostMad;
        @JsonProperty("target_audience")
        public String targetAudience;
        @JsonProperty("estimated_participants")
        public Integer estimatedParticipants;
        @JsonProperty("logistics_needs")
        public List<String> logisticsNeeds;
    }

    public static class AiBatchRequest {
        public List<AiProposalRequestItem> proposals;
    }

    public static class CriteriaScores {
        public double socialImpact;
        public double relevance;
        public double feasibility;
        public double budget;
        public double citizenSupport;
    }

    public static class SimilarProposal {
        public Long id;
        public String title;
        public double similarityScore;
        public Double distanceMeters;
    }

    public static class EvidenceDoc {
        public String documentId;
        public String title;
        public String excerpt;
        public boolean isVerified;
        public double similarity;
    }

    public static class AiEvaluatedProposalItem {
        @JsonProperty("proposal_id")
        public Long proposalId;
        @JsonProperty("routing_queue")
        public String routingQueue;
        @JsonProperty("eligibility_status")
        public String eligibilityStatus;
        @JsonProperty("spam_reason")
        public String spamReason;
        @JsonProperty("detected_language")
        public String detectedLanguage;
        @JsonProperty("matched_holiday_id")
        public String matchedHolidayId;
        @JsonProperty("matched_holiday_name")
        public String matchedHolidayName;
        @JsonProperty("estimated_cost_mad")
        public Double estimatedCostMad;
        @JsonProperty("extracted_data")
        public Map<String, Object> extractedData;
        public CriteriaScores scores;
        @JsonProperty("final_score")
        public Double finalScore;
        @JsonProperty("similar_proposals")
        public List<SimilarProposal> similarProposals;
        public List<String> strengths;
        public List<String> risks;
        @JsonProperty("missing_information")
        public List<String> missingInformation;
        public List<EvidenceDoc> evidence;
        @JsonProperty("rag_reason")
        public String ragReason;
        @JsonProperty("model_version")
        public String modelVersion;
    }

    public static class AiBatchResponse {
        @JsonProperty("evaluated_proposals")
        public List<AiEvaluatedProposalItem> evaluatedProposals;
    }

    public static class RankedProposalView {
        public Long id;
        public Integer rank;
        public String title;
        public String theme;
        public String address;
        public Double latitude;
        public Double longitude;
        public String description;
        public String authorName;
        public Long userId;
        public Integer votes;
        public String status;
        public Set<Long> voterIds;
        public LocalDateTime createdAt;
        public String targetHolidayId;
        public Double estimatedCostMad;
        public String targetAudience;
        public Integer estimatedParticipants;
        public List<String> logisticsNeeds;
        public String routingQueue;
        public String eligibilityStatus;
        public String spamReason;
        public String detectedLanguage;
        public String matchedHolidayId;
        public String matchedHolidayName;
        public Map<String, Object> extractedData;
        public CriteriaScores scores;
        public Double ragScore;
        public Double manualScore;
        public boolean humanOverride;
        public String humanOverrideReason;
        public String reviewedBy;
        public LocalDateTime reviewedAt;
        public List<SimilarProposal> similarProposals;
        public List<String> strengths;
        public List<String> risks;
        public List<String> missingInformation;
        public List<EvidenceDoc> evidence;
        public String ragReason;
        public String modelVersion;
    }
}