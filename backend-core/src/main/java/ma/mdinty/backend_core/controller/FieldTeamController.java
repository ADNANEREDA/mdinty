package ma.mdinty.backend_core.controller;

import lombok.RequiredArgsConstructor;
import ma.mdinty.backend_core.entity.Incident;
import ma.mdinty.backend_core.entity.TeamMember;
import ma.mdinty.backend_core.repository.IncidentRepository;
import ma.mdinty.backend_core.repository.TeamMemberRepository;
import ma.mdinty.backend_core.service.MinioService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.time.LocalDateTime;
import java.util.List;

@RestController
@RequestMapping("/api/field-team")
@RequiredArgsConstructor
@CrossOrigin(origins = "http://localhost:4200")
public class FieldTeamController {

    private final IncidentRepository incidentRepository;
    private final TeamMemberRepository teamMemberRepository;
    private final MinioService minioService;

    @GetMapping("/{teamKey}/missions")
    public ResponseEntity<List<Incident>> getTeamMissions(@PathVariable String teamKey) {
        return ResponseEntity.ok(incidentRepository.findByAssignedTeamOrderByAssignedAtDesc(teamKey));
    }

    @GetMapping("/{teamKey}/members")
    public ResponseEntity<List<TeamMember>> getTeamMembers(@PathVariable String teamKey) {
        return ResponseEntity.ok(teamMemberRepository.findByTeamKeyOrderByIdAsc(teamKey));
    }

    @PostMapping("/{teamKey}/members")
    public ResponseEntity<TeamMember> addTeamMember(
            @PathVariable String teamKey,
            @RequestBody TeamMember member) {
        member.setTeamKey(teamKey);
        member.setActive(true);
        return ResponseEntity.ok(teamMemberRepository.save(member));
    }

    @PostMapping("/incidents/{id}/resolve")
    public ResponseEntity<Incident> resolveMission(
            @PathVariable Long id,
            @RequestParam("resolutionNote") String resolutionNote,
            @RequestParam(value = "participatingMembers", required = false) String participatingMembers,
            @RequestParam(value = "interventionSummary", required = false) String interventionSummary,
            @RequestParam(value = "actualCostMad", required = false) Double actualCostMad,
            @RequestParam(value = "agentsCount", required = false) Integer agentsCount,
            @RequestParam(value = "materialsUsed", required = false) String materialsUsed,
            @RequestParam("photo") MultipartFile photo) {

        Incident incident = incidentRepository.findById(id)
                .orElseThrow(() -> new RuntimeException("Incident introuvable : " + id));

        // Upload de la photo après résolution sur MinIO
        String resolvedPhotoUrl = minioService.uploadPhoto(photo);

        StringBuilder reportBuilder = new StringBuilder(resolutionNote.trim());
        if (participatingMembers != null && !participatingMembers.isBlank()) {
            reportBuilder.append("\nMembres mobilisés : ").append(participatingMembers.trim());
        }

        incident.setResolutionNote(reportBuilder.toString());
        incident.setResolutionPhotoUrl(resolvedPhotoUrl);
        incident.setPhotoUrl(resolvedPhotoUrl); // Remplace la photo initiale par la photo résolue

        if (interventionSummary != null && !interventionSummary.isBlank()) {
            incident.setInterventionSummary(interventionSummary.trim());
        }
        if (actualCostMad != null) {
            incident.setActualCostMad(actualCostMad);
        }
        if (agentsCount != null) {
            incident.setAgentsCount(agentsCount);
        }
        if (materialsUsed != null && !materialsUsed.isBlank()) {
            incident.setMaterialsUsed(materialsUsed.trim());
        }

        incident.setStatus("RESOLU");
        incident.setResolvedAt(LocalDateTime.now());

        return ResponseEntity.ok(incidentRepository.save(incident));
    }
}