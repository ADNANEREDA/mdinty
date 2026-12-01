import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { NavbarComponent } from '../../layout/navbar/navbar';
import { FooterComponent } from '../../layout/footer/footer';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule, RouterLink, NavbarComponent, FooterComponent],
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss'
})
export class HomeComponent {
  highlights = [
    {
      icon: '📍',
      title: 'Signalement Géolocalisé',
      description: 'Signalez en 30 secondes un problème de voirie, éclairage ou propreté dans votre quartier à Fès.'
    },
    {
      icon: '🤖',
      title: 'Routage Intelligent IA',
      description: 'Notre moteur IA analyse la priorité et oriente automatiquement le dossier vers le bon service municipal.'
    },
    {
      icon: '🛠️',
      title: 'Action Terrain Suivie',
      description: 'Suivez chaque étape de l’intervention des équipes techniques jusqu’à la résolution complète.'
    },
    {
      icon: '💡',
      title: 'Idées Citoyennes',
      description: 'Proposez des projets d’aménagement pour Fès et suivez les initiatives retenues sur le blog officiel.'
    }
  ];

  featuredNews = [
    {
      category: 'Environnement',
      district: 'Saïss · Route d’Immouzzer',
      title: 'Plantation d’oliviers et d’arbres résistants à la sécheresse',
      summary: 'Déploiement d’une nouvelle ceinture verte urbaine pour renforcer la fraîcheur des axes principaux de Fès.'
    },
    {
      category: 'Éclairage Public',
      district: 'Médina & Bab Boujloud',
      title: 'Modernisation LED basse consommation autour des remparts',
      summary: 'Amélioration de la sécurité nocturne et valorisation architecturale grâce à un éclairage intelligent.'
    },
    {
      category: 'Mobilité & Voirie',
      district: 'Ville Nouvelle · Agdal',
      title: 'Réhabilitation accélérée des axes piétons et passages sécurisés',
      summary: 'Intervention coordonnée des équipes terrain suite aux signalements prioritaires des habitants.'
    }
  ];
}