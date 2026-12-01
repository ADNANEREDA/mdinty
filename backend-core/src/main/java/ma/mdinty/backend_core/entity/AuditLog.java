package ma.mdinty.backend_core.entity;

import jakarta.persistence.*;
import java.time.LocalDateTime;

@Entity
@Table(name = "audit_logs")
public class AuditLog {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 80)
    private String action; // USER_CREATED, ROLE_UPDATED, USER_STATUS_TOGGLED, BLOG_PUBLISHED, INCIDENT_ESCALATED

    @Column(name = "target_type", nullable = false, length = 40)
    private String targetType; // USER, INCIDENT, PROPOSAL, BLOG_POST

    @Column(name = "target_id", length = 80)
    private String targetId;

    @Column(nullable = false, length = 600)
    private String details;

    @Column(name = "actor_email", nullable = false)
    private String actorEmail;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    public AuditLog() {}

    public AuditLog(String action, String targetType, String targetId, String details, String actorEmail) {
        this.action = action;
        this.targetType = targetType;
        this.targetId = targetId;
        this.details = details;
        this.actorEmail = actorEmail;
    }

    public Long getId() { return id; }
    public String getAction() { return action; }
    public String getTargetType() { return targetType; }
    public String getTargetId() { return targetId; }
    public String getDetails() { return details; }
    public String getActorEmail() { return actorEmail; }
    public LocalDateTime getCreatedAt() { return createdAt; }
}