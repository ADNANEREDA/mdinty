import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { NavbarComponent } from '../../layout/navbar/navbar';
import { FooterComponent } from '../../layout/footer/footer';

@Component({
  selector: 'app-about',
  standalone: true,
  imports: [CommonModule, RouterLink, NavbarComponent, FooterComponent],
  templateUrl: './about.component.html',
  styleUrl: './about.component.scss',
})
export class AboutComponent {
  pillars = [
    {
      badge: 'Vision',
      title: 'Notre Vision',
      accent: 'navy',
      summary:
        'Connecter les citoyens de Fès, les chefs de service et les équipes terrain autour d’une gestion urbaine plus rapide, lisible et humaine.',
      points: [
        'Valoriser le patrimoine de Fès tout en modernisant le service de proximité',
        'Raccourcir le circuit entre le signalement citoyen et l’intervention',
        'Favoriser la co-construction via les propositions locales',
      ],
    },
    {
      badge: 'Parcours',
      title: 'Comment ça marche',
      accent: 'amber',
      summary:
        'Un cycle structuré en 4 étapes claires pour transformer chaque problème signalé ou idée proposée en action concrète.',
      points: [
        '1. Signaler : localisation, photo et description en quelques clics',
        '2. Analyser par l’IA : catégorisation, priorité et orientation vers le bon service',
        '3. Intervenir : prise en charge et suivi des coûts sur le terrain',
        '4. Résoudre : clôture transparente et partage sur le portail',
      ],
    },
    {
      badge: 'Intelligence',
      title: 'L’impact de l’IA',
      accent: 'blue',
      summary:
        'L’intelligence artificielle assiste les citoyens et les responsables pour gagner du temps sans jamais remplacer la décision humaine.',
      points: [
        'Assistance citoyenne contextuelle (RAG) pour guider et structurer les demandes',
        'Aide à la priorisation et à la synthèse des dossiers pour les services',
        'Meilleure lisibilité des besoins par quartier à Fès',
      ],
    },
    {
      badge: 'Confiance',
      title: 'La Transparence',
      accent: 'emerald',
      summary:
        'Des indicateurs clairs, un suivi des statuts et une traçabilité des actions pour renforcer la confiance au quotidien.',
      points: [
        'Suivi visible de l’avancement des incidents et propositions',
        'Suivi budgétaire et traçabilité via le journal d’audit',
        'Publication des avancées et projets marquants de la ville',
      ],
    },
  ];

  rolesOverview = [
    {
      role: 'Citoyen',
      description:
        'Déclare les incidents de proximité, soumet des propositions pour son quartier, suit l’état de ses demandes et consulte les actualités.',
    },
    {
      role: 'Chef de Service',
      description:
        'Supervise les dossiers de son pôle (voirie, éclairage, propreté, espaces verts), organise les priorités et coordonne les équipes.',
    },
    {
      role: 'Équipe Terrain',
      description:
        'Exécute les interventions sur place, met à jour l’avancement réel, renseigne les coûts d’intervention et clôture les tickets.',
    },
    {
      role: 'Administrateur',
      description:
        'Pilote la vue globale, gère les comptes et rôles, modère/republie les propositions et actualités, et consulte l’audit.',
    },
  ];
}