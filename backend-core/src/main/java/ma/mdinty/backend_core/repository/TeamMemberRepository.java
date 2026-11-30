package ma.mdinty.backend_core.repository;

import ma.mdinty.backend_core.entity.Incident;
import ma.mdinty.backend_core.entity.TeamMember;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface TeamMemberRepository extends JpaRepository<TeamMember, Long> {
    List<TeamMember> findByTeamKeyOrderByIdAsc(String teamKey);
}