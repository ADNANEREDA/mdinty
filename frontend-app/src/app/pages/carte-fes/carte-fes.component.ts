import {
  AfterViewInit,
  Component,
  computed,
  ElementRef,
  inject,
  OnDestroy,
  PLATFORM_ID,
  signal,
  ViewChild,
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { NavbarComponent } from '../../layout/navbar/navbar';
import { FooterComponent } from '../../layout/footer/footer';

export interface FesMapPoint {
  id: number | string;
  title: string;
  category: 'Voirie' | 'Éclairage' | 'Propreté' | 'Environnement' | 'Autre';
  status: 'EN_COURS' | 'RESOLU' | 'NOUVEAU';
  district: string;
  lat: number;
  lng: number;
  description: string;
  updatedAt: string;
}

@Component({
  selector: 'app-carte-fes',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, NavbarComponent, FooterComponent],
  templateUrl: './carte-fes.component.html',
  styleUrl: './carte-fes.component.scss',
})
export class CarteFesComponent implements AfterViewInit, OnDestroy {
  @ViewChild('fesMapContainer') mapContainer?: ElementRef<HTMLDivElement>;

  private http = inject(HttpClient);
  private platformId = inject(PLATFORM_ID);
  private isBrowser = isPlatformBrowser(this.platformId);

  private leafletLib: any = null;
  private mapInstance: any = null;
  private markersLayer: any = null;

  private readonly incidentsApiUrl = 'http://localhost:8080/api/incidents';

  categories: Array<'Tous' | FesMapPoint['category']> = [
    'Tous',
    'Voirie',
    'Éclairage',
    'Propreté',
    'Environnement',
    'Autre',
  ];

  selectedCategory = signal<'Tous' | FesMapPoint['category']>('Tous');
  selectedStatus = signal<'TOUS' | FesMapPoint['status']>('TOUS');
  searchQuery = signal<string>('');
  selectedPoint = signal<FesMapPoint | null>(null);
  mapReady = signal<boolean>(false);

  points = signal<FesMapPoint[]>(this.getFesSamplePoints());

  filteredPoints = computed(() => {
    const cat = this.selectedCategory();
    const st = this.selectedStatus();
    const q = this.searchQuery().trim().toLowerCase();

    return this.points().filter((pt) => {
      const matchCat = cat === 'Tous' || pt.category === cat;
      const matchStatus = st === 'TOUS' || pt.status === st;
      const matchQuery =
        !q ||
        pt.title.toLowerCase().includes(q) ||
        pt.district.toLowerCase().includes(q) ||
        pt.description.toLowerCase().includes(q);
      return matchCat && matchStatus && matchQuery;
    });
  });

  ngAfterViewInit(): void {
    if (!this.isBrowser) {
      return;
    }
    this.loadIncidentsFromApi();
    this.initLeafletMap();
  }

  ngOnDestroy(): void {
    if (this.mapInstance) {
      this.mapInstance.remove();
      this.mapInstance = null;
    }
  }

  private loadIncidentsFromApi(): void {
    const token =
      localStorage.getItem('token') ||
      localStorage.getItem('access_token') ||
      localStorage.getItem('jwt');

    const headers = token
      ? new HttpHeaders({ Authorization: `Bearer ${token}` })
      : undefined;

    this.http.get<any>(this.incidentsApiUrl, { headers }).subscribe({
      next: (res) => {
        const list = Array.isArray(res)
          ? res
          : res?.content ?? res?.data ?? res?.incidents ?? [];
        const mapped = list
          .map((item: any, idx: number) => this.mapIncidentToPoint(item, idx))
          .filter((pt: FesMapPoint | null): pt is FesMapPoint => pt !== null);

        if (mapped.length > 0) {
          this.points.set(mapped);
          this.renderMarkers();
        }
      },
      error: () => {
        // Conserve les points représentatifs de Fès si l'API est indisponible ou protégée
      },
    });
  }

  private mapIncidentToPoint(raw: any, index: number): FesMapPoint | null {
    const lat = Number(
      raw?.latitude ?? raw?.lat ?? raw?.y ?? raw?.location?.lat ?? raw?.coordinates?.lat
    );
    const lng = Number(
      raw?.longitude ?? raw?.lng ?? raw?.lon ?? raw?.x ?? raw?.location?.lng ?? raw?.coordinates?.lng
    );

    if (Number.isNaN(lat) || Number.isNaN(lng)) {
      return null;
    }

    const title = String(
      raw?.title ?? raw?.titre ?? raw?.subject ?? raw?.name ?? 'Signalement urbain · Fès'
    ).trim();

    const description = String(
      raw?.description ??
        raw?.details ??
        raw?.commentaire ??
        raw?.summary ??
        'Point suivi sur la carte intelligente de Fès.'
    ).trim();

    const catCandidate =
      raw?.category?.name ??
      raw?.category?.label ??
      raw?.category ??
      raw?.categorie?.name ??
      raw?.categorie?.label ??
      raw?.categorie ??
      raw?.type?.name ??
      raw?.type ??
      raw?.service?.name ??
      raw?.service ??
      raw?.pole ??
      raw?.departement ??
      '';

    const haystack = `${String(catCandidate)} ${title} ${description}`
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase();

    let category: FesMapPoint['category'] = 'Autre';
    if (
      haystack.includes('VOIR') ||
      haystack.includes('ROUT') ||
      haystack.includes('CHAUSS') ||
      haystack.includes('TROTTOIR') ||
      haystack.includes('NID')
    ) {
      category = 'Voirie';
    } else if (
      haystack.includes('ECLAIR') ||
      haystack.includes('LUMI') ||
      haystack.includes('LED') ||
      haystack.includes('CANDELABRE') ||
      haystack.includes('LAMPE')
    ) {
      category = 'Éclairage';
    } else if (
      haystack.includes('PROPR') ||
      haystack.includes('DECH') ||
      haystack.includes('POUBELL') ||
      haystack.includes('ORDUR') ||
      haystack.includes('COLLECT') ||
      haystack.includes('NETTOY')
    ) {
      category = 'Propreté';
    } else if (
      haystack.includes('ENV') ||
      haystack.includes('VERT') ||
      haystack.includes('ARBR') ||
      haystack.includes('PARC') ||
      haystack.includes('JARDIN') ||
      haystack.includes('EAU')
    ) {
      category = 'Environnement';
    }

    const rawStatus = String(
      raw?.status?.name ??
        raw?.status ??
        raw?.statut?.name ??
        raw?.statut ??
        raw?.state ??
        'NOUVEAU'
    )
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase();

    let status: FesMapPoint['status'] = 'NOUVEAU';
    if (
      rawStatus.includes('RESO') ||
      rawStatus.includes('CLOT') ||
      rawStatus.includes('TERM') ||
      rawStatus.includes('DONE') ||
      rawStatus.includes('TRAITE')
    ) {
      status = 'RESOLU';
    } else if (
      rawStatus.includes('COURS') ||
      rawStatus.includes('INTER') ||
      rawStatus.includes('PROGRESS') ||
      rawStatus.includes('ASSIGNE')
    ) {
      status = 'EN_COURS';
    }

    const district = String(
      raw?.district?.name ??
        raw?.district ??
        raw?.quartier?.name ??
        raw?.quartier ??
        raw?.zone ??
        raw?.address ??
        'Fès'
    ).trim();

    return {
      id: raw?.id ?? index + 1,
      title,
      category,
      status,
      district: district || 'Fès',
      lat,
      lng,
      description,
      updatedAt:
        raw?.updatedAt?.slice?.(0, 10) ??
        raw?.createdAt?.slice?.(0, 10) ??
        raw?.date?.slice?.(0, 10) ??
        'Récent',
    };
  }

  private async initLeafletMap(): Promise<void> {
    if (!this.mapContainer?.nativeElement) {
      return;
    }

    try {
      const L = await import('leaflet');
      this.leafletLib = L.default ?? L;

      this.mapInstance = this.leafletLib.map(this.mapContainer.nativeElement, {
        center: [34.0331, -5.0003],
        zoom: 13,
      });

      this.leafletLib
        .tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap contributors · Mdinty Fès',
          maxZoom: 19,
        })
        .addTo(this.mapInstance);

      this.markersLayer = this.leafletLib.layerGroup().addTo(this.mapInstance);
      this.mapReady.set(true);
      this.renderMarkers();

      setTimeout(() => {
        this.mapInstance?.invalidateSize();
      }, 100);
    } catch (err) {
      console.warn('Leaflet non initialisé:', err);
      this.mapReady.set(false);
    }
  }

  private renderMarkers(): void {
    if (!this.mapInstance || !this.markersLayer || !this.leafletLib) {
      return;
    }

    this.mapInstance.invalidateSize();
    this.markersLayer.clearLayers();

    for (const pt of this.filteredPoints()) {
      const color =
        pt.status === 'RESOLU'
          ? '#10b981'
          : pt.status === 'EN_COURS'
            ? '#f59e0b'
            : '#38bdf8';

      const marker = this.leafletLib
        .circleMarker([pt.lat, pt.lng], {
          radius: 9,
          fillColor: color,
          color: '#061529',
          weight: 2,
          opacity: 1,
          fillOpacity: 0.92,
        })
        .bindPopup(`<strong>${pt.title}</strong><br/><span>${pt.district}</span>`);

      marker.on('click', () => {
        this.focusPoint(pt, false);
      });

      marker.addTo(this.markersLayer);
    }
  }

  setCategory(cat: 'Tous' | FesMapPoint['category']): void {
    this.selectedCategory.set(cat);
    this.renderMarkers();
  }

  setStatus(st: 'TOUS' | FesMapPoint['status']): void {
    this.selectedStatus.set(st);
    this.renderMarkers();
  }

  onSearchChange(value: string): void {
    this.searchQuery.set(value);
    this.renderMarkers();
  }

  focusPoint(pt: FesMapPoint, zoomToPoint = true): void {
    this.selectedPoint.set(pt);
    if (this.mapInstance && zoomToPoint) {
      this.mapInstance.setView([pt.lat, pt.lng], 15, { animate: true });
    }
  }

  resetCenterFes(): void {
    this.selectedPoint.set(null);
    if (this.mapInstance) {
      this.mapInstance.setView([34.0331, -5.0003], 13, { animate: true });
    }
  }

  statusLabel(status: FesMapPoint['status']): string {
    if (status === 'RESOLU') return 'Résolu';
    if (status === 'EN_COURS') return 'En intervention';
    return 'Nouveau';
  }

  private getFesSamplePoints(): FesMapPoint[] {
    return [
      {
        id: 1,
        title: 'Modernisation éclairage LED Bab Boujloud',
        category: 'Éclairage',
        status: 'EN_COURS',
        district: 'Médina · Bab Boujloud',
        lat: 34.0608,
        lng: -4.9838,
        description:
          'Remplacement de candélabres et réglage des flux lumineux autour de l’entrée historique de la Médina.',
        updatedAt: 'Aujourd’hui',
      },
      {
        id: 2,
        title: 'Reprise chaussée & marquage avenue Hassan II',
        category: 'Voirie',
        status: 'RESOLU',
        district: 'Ville Nouvelle · Centre',
        lat: 34.0369,
        lng: -5.0014,
        description:
          'Réfection des zones roulantes et sécurisation des passages piétons sur l’axe principal.',
        updatedAt: 'Hier',
      },
      {
        id: 3,
        title: 'Ceinture verte & plantation d’oliviers Saïss',
        category: 'Environnement',
        status: 'EN_COURS',
        district: 'Saïss · Route d’Immouzzer',
        lat: 34.0052,
        lng: -5.0076,
        description:
          'Déploiement d’arbres adaptés au climat de Fès avec système d’irrigation économe.',
        updatedAt: '28 Nov 2026',
      },
      {
        id: 4,
        title: 'Optimisation points de collecte à Narjiss',
        category: 'Propreté',
        status: 'NOUVEAU',
        district: 'Hay Narjiss',
        lat: 34.0418,
        lng: -4.9592,
        description:
          'Signalement citoyen pour renforcer la fréquence de collecte sur les heures de pointe.',
        updatedAt: '26 Nov 2026',
      },
      {
        id: 5,
        title: 'Éclairage & aménagement piéton à Bensouda',
        category: 'Éclairage',
        status: 'NOUVEAU',
        district: 'Bensouda',
        lat: 34.0585,
        lng: -4.9465,
        description:
          'Vérification de points lumineux et amélioration de la visibilité en soirée.',
        updatedAt: '25 Nov 2026',
      },
    ];
  }
}