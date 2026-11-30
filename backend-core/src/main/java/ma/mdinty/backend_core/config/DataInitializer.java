package ma.mdinty.backend_core.config;

import ma.mdinty.backend_core.entity.Role;
import ma.mdinty.backend_core.entity.TeamMember;
import ma.mdinty.backend_core.entity.User;
import ma.mdinty.backend_core.repository.TeamMemberRepository;
import ma.mdinty.backend_core.repository.UserRepository;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.util.List;

@Configuration
public class DataInitializer {

    @Bean
    CommandLineRunner initDatabase(UserRepository userRepository, TeamMemberRepository teamMemberRepository) {
        return args -> {
            // 1. Comptes de base (gardés tels quels s'ils n'existent pas)
            createUserIfMissing(userRepository, "Alami", "Hassan", "admin@fes.ma", "0661000001",
                    "password123", Role.ADMIN, "Direction Générale");
            createUserIfMissing(userRepository, "Bennani", "Karim", "chef@fes.ma", "0661000002",
                    "password123", Role.CHEF_SERVICE, "Voirie et Éclairage");
            createUserIfMissing(userRepository, "Tazi", "Youssef", "equipe@fes.ma", "0661000003",
                    "password123", Role.MEMBRE_EQUIPE, "Voirie et Éclairage");
            createUserIfMissing(userRepository, "Idrissi", "Salma", "citoyen@fes.ma", "0661000004",
                    "password123", Role.CITOYEN, null);

            // 2. Les 3 Chefs d'Équipe Terrain (1 par pôle : Infrastructure, Eau-Élec-Éclairage, Nadafa)
            createUserIfMissing(userRepository, "Mansouri", "Youssef", "terrain.infra@fes.ma", "0661000101",
                    "terrain1234", Role.MEMBRE_EQUIPE, "EQUIPE_INFRASTRUCTURE");
            createUserIfMissing(userRepository, "Bennani", "Karim", "terrain.utilitie@fes.ma", "0661000201",
                    "terrain1234", Role.MEMBRE_EQUIPE, "EQUIPE_ELECTRICITE_EAU");
            createUserIfMissing(userRepository, "El Fassi", "Rachid", "terrain.proprete@fes.ma", "0661000301",
                    "terrain1234", Role.MEMBRE_EQUIPE, "EQUIPE_NADAFA");
                 // Comptes Chef de Service alignés avec le tableau de l'équipe
createUserIfMissing(userRepository, "Chef", "Infra", "chef.infra@fes.ma", "0661000011",
        "infra1234", Role.CHEF_SERVICE, "Voirie & Infrastructures");
createUserIfMissing(userRepository, "Chef", "Utilites", "chef.utilitie@fes.ma", "0661000012",
        "utilitie1234", Role.CHEF_SERVICE, "Eau, Électricité & Éclairage");
createUserIfMissing(userRepository, "Chef", "Proprete", "chef.Proprete@fes.ma", "0661000013",
        "Proprete1234", Role.CHEF_SERVICE, "Propreté Urbaine (Nadafa)");
createUserIfMissing(userRepository, "Chef", "Propos", "chef.propos@fes.ma", "0661000014",
        "propos1234", Role.CHEF_SERVICE, "Propositions Citoyennes");
            // 3. Membres initiaux des 3 équipes terrain
            if (teamMemberRepository.count() == 0) {
                teamMemberRepository.saveAll(List.of(
                        TeamMember.builder().fullName("Youssef Mansouri").roleTitle("Chef d'équipe Voirie").phone("0661000101").teamKey("EQUIPE_INFRASTRUCTURE").active(true).build(),
                        TeamMember.builder().fullName("Hamza Tazi").roleTitle("Technicien chaussée & enrobé").phone("0661000102").teamKey("EQUIPE_INFRASTRUCTURE").active(true).build(),

                        TeamMember.builder().fullName("Karim Bennani").roleTitle("Chef d'équipe Eau & Élec").phone("0661000201").teamKey("EQUIPE_ELECTRICITE_EAU").active(true).build(),
                        TeamMember.builder().fullName("Anass Berrada").roleTitle("Électricien éclairage public").phone("0661000202").teamKey("EQUIPE_ELECTRICITE_EAU").active(true).build(),
                        TeamMember.builder().fullName("Salma Idrissi").roleTitle("Technicienne eau & assainissement").phone("0661000203").teamKey("EQUIPE_ELECTRICITE_EAU").active(true).build(),

                        TeamMember.builder().fullName("Rachid El Fassi").roleTitle("Chef d'équipe Nadafa").phone("0661000301").teamKey("EQUIPE_NADAFA").active(true).build(),
                        TeamMember.builder().fullName("Omar Alaoui").roleTitle("Agent collecte & nettoyage").phone("0661000302").teamKey("EQUIPE_NADAFA").active(true).build()
                ));
            }


            System.out.println("✅ Données initiales & 3 équipes terrain synchronisées dans PostgreSQL !");
        };
    }

    private void createUserIfMissing(
            UserRepository userRepository,
            String nom,
            String prenom,
            String email,
            String telephone,
            String password,
            Role role,
            String serviceName
    ) {
        if (userRepository.findByEmail(email).isEmpty()) {
            userRepository.save(new User(nom, prenom, email, telephone, password, role, serviceName));
        }
    }
}