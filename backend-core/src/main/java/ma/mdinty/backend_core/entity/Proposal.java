package ma.mdinty.backend_core.entity;

import jakarta.persistence.*;
import java.time.LocalDateTime;
import java.util.HashSet;
import java.util.Set;

@Entity
@Table(name = "proposals")
public class Proposal {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String title;

    @Column(nullable = false)
    private String theme;

    @Column(nullable = false)
    private String address;

    @Column(nullable = false)
    private Double latitude;

    @Column(nullable = false)
    private Double longitude;

    @Column(nullable = false, length = 1500)
    private String description;

    @Column(name = "author_name", nullable = false)
    private String authorName;

    @Column(name = "user_id")
    private Long userId;

    @Column(nullable = false)
    private Integer votes = 1;

    @Column(nullable = false)
    private String status = "EN_EXAMEN"; // EN_EXAMEN, PLANIFIEE, APPROUVEE, REJETEE

    @Column(name = "target_holiday_id")
    private String targetHolidayId;

    @Column(name = "estimated_cost_mad")
    private Double estimatedCostMad;

    @Column(name = "target_audience")
    private String targetAudience;

    @Column(name = "estimated_participants")
    private Integer estimatedParticipants;

    @Column(name = "logistics_needs_json", length = 1000)
    private String logisticsNeedsJson;

    @Column(name = "manual_routing_queue")
    private String manualRoutingQueue; // ELIGIBLE, NEEDS_REVIEW, SPAM

    @Column(name = "manual_score")
    private Double manualScore;

    @Column(name = "human_override", nullable = false, columnDefinition = "boolean not null default false")
    private Boolean humanOverride = false;

    @Column(name = "human_override_reason", length = 1000)
    private String humanOverrideReason;

    @Column(name = "reviewed_by")
    private String reviewedBy;

    @Column(name = "reviewed_at")
    private LocalDateTime reviewedAt;

    @Column(name = "last_ai_score")
    private Double lastAiScore;

    @Column(name = "last_compliance_status")
    private String lastComplianceStatus;

    @Column(name = "last_ai_model_version")
    private String lastAiModelVersion;

    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "proposal_voters", joinColumns = @JoinColumn(name = "proposal_id"))
    @Column(name = "user_id")
    private Set<Long> voterIds = new HashSet<>();

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    public Proposal() {
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }

    public String getTheme() { return theme; }
    public void setTheme(String theme) { this.theme = theme; }

    public String getAddress() { return address; }
    public void setAddress(String address) { this.address = address; }

    public Double getLatitude() { return latitude; }
    public void setLatitude(Double latitude) { this.latitude = latitude; }

    public Double getLongitude() { return longitude; }
    public void setLongitude(Double longitude) { this.longitude = longitude; }

    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }

    public String getAuthorName() { return authorName; }
    public void setAuthorName(String authorName) { this.authorName = authorName; }

    public Long getUserId() { return userId; }
    public void setUserId(Long userId) { this.userId = userId; }

    public Integer getVotes() { return votes; }
    public void setVotes(Integer votes) { this.votes = votes; }

    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }

    public String getTargetHolidayId() { return targetHolidayId; }
    public void setTargetHolidayId(String targetHolidayId) { this.targetHolidayId = targetHolidayId; }

    public Double getEstimatedCostMad() { return estimatedCostMad; }
    public void setEstimatedCostMad(Double estimatedCostMad) { this.estimatedCostMad = estimatedCostMad; }

    public String getTargetAudience() { return targetAudience; }
    public void setTargetAudience(String targetAudience) { this.targetAudience = targetAudience; }

    public Integer getEstimatedParticipants() { return estimatedParticipants; }
    public void setEstimatedParticipants(Integer estimatedParticipants) { this.estimatedParticipants = estimatedParticipants; }

    public String getLogisticsNeedsJson() { return logisticsNeedsJson; }
    public void setLogisticsNeedsJson(String logisticsNeedsJson) { this.logisticsNeedsJson = logisticsNeedsJson; }

    public String getManualRoutingQueue() { return manualRoutingQueue; }
    public void setManualRoutingQueue(String manualRoutingQueue) { this.manualRoutingQueue = manualRoutingQueue; }

    public Double getManualScore() { return manualScore; }
    public void setManualScore(Double manualScore) { this.manualScore = manualScore; }

    public Boolean getHumanOverride() { return humanOverride; }
    public void setHumanOverride(Boolean humanOverride) { this.humanOverride = humanOverride; }

    public String getHumanOverrideReason() { return humanOverrideReason; }
    public void setHumanOverrideReason(String humanOverrideReason) { this.humanOverrideReason = humanOverrideReason; }

    public String getReviewedBy() { return reviewedBy; }
    public void setReviewedBy(String reviewedBy) { this.reviewedBy = reviewedBy; }

    public LocalDateTime getReviewedAt() { return reviewedAt; }
    public void setReviewedAt(LocalDateTime reviewedAt) { this.reviewedAt = reviewedAt; }

    public Double getLastAiScore() { return lastAiScore; }
    public void setLastAiScore(Double lastAiScore) { this.lastAiScore = lastAiScore; }

    public String getLastComplianceStatus() { return lastComplianceStatus; }
    public void setLastComplianceStatus(String lastComplianceStatus) { this.lastComplianceStatus = lastComplianceStatus; }

    public String getLastAiModelVersion() { return lastAiModelVersion; }
    public void setLastAiModelVersion(String lastAiModelVersion) { this.lastAiModelVersion = lastAiModelVersion; }

    public Set<Long> getVoterIds() { return voterIds; }
    public void setVoterIds(Set<Long> voterIds) { this.voterIds = voterIds; }

    public LocalDateTime getCreatedAt() { return createdAt; }
}