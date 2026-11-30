package ma.mdinty.backend_core.entity;

import jakarta.persistence.*;
import lombok.*;

@Entity
@Table(name = "team_members")
@Getter @Setter @NoArgsConstructor @AllArgsConstructor @Builder
public class TeamMember {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String fullName;

    @Column(nullable = false)
    private String roleTitle;

    private String phone;

    @Column(nullable = false)
    private String teamKey; // EQUIPE_INFRASTRUCTURE, EQUIPE_ELECTRICITE_EAU ou EQUIPE_NADAFA

    @Builder.Default
    private Boolean active = true;
}