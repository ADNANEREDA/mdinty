import {
  Component,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { FieldTeamService } from './field-team.service';
import {
  FIELD_TEAMS,
  SERVICE_CONFIG,
  ServiceIncident,
  TeamKey,
  TeamMember,
  detectFesDistrict,
  getCategoryFrenchLabel,
  getStatusFrenchLabel
} from '../../chef/dashboard/chef.model';

export interface MaterialUsedItem {
  name: string;
  quantity: number;
  unitCostMad: number;
}

@Component({
  selector: 'app-field-team-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './dashboard.html'
})
export class FieldTeamDashboard implements OnInit, OnDestroy {
  private fieldTeamService = inject(FieldTeamService);
  private router = inject(Router);

  readonly fallbackPhoto =
    'https://images.unsplash.com/photo-1515162816999-a0c47dc192f7?w=800';
  readonly categoryLabel = getCategoryFrenchLabel;
  readonly statusLabel = getStatusFrenchLabel;
  readonly detectFesDistrict = detectFesDistrict;

  // Point de départ de repli : Commune de Fès
  readonly COMMUNE_FES = {
    label: 'Commune de Fès',
    lat: 34.0372,
    lng: -5.0028
  };

  currentUser = signal<{
    id?: number;
    prenom?: string;
    nom?: string;
    email?: string;
    role?: string;
    teamKey?: TeamKey;
    serviceName?: string;
  }>({});

  teamKey = signal<TeamKey>('EQUIPE_INFRASTRUCTURE');
  statusFilter = signal<'ALL' | 'EN_COURS' | 'RESOLU'>('EN_COURS');
  missions = signal<ServiceIncident[]>([]);
  members = signal<TeamMember[]>([]);
  selectedMission = signal<ServiceIncident | null>(null);
  loading = signal(false);
  locating = signal(false);

  currentOrigin = signal<{ label: string; lat: number; lng: number }>({
    ...this.COMMUNE_FES
  });

  // Formulaire rapport & photo après résolution
  resolutionNote = signal('');
  interventionSummary = signal('');
  actualCostMad = signal<number | null>(null);
  agentsCount = signal<number | null>(null);
  materialsUsed = signal<MaterialUsedItem[]>([]);

  // Ajout d'une ligne de matériel
  newMaterialName = signal('');
  newMaterialQty = signal<number | null>(1);
  newMaterialUnitCost = signal<number | null>(0);

  selectedPhoto = signal<File | null>(null);
  photoPreviewUrl = signal<string | null>(null);
  selectedMemberIds = signal<number[]>([]);
  submitting = signal(false);

  // Ajout d'un membre
  showAddMemberForm = signal(false);
  newMemberName = signal('');
  newMemberRole = signal('');
  newMemberPhone = signal('');

  routeInfo = signal<{ distanceKm: string; durationMin: number } | null>(null);
  toast = signal<{ message: string; type: 'success' | 'info' } | null>(null);

  private map: any = null;
  private maplibregl: any = null;
  private markers: any[] = [];
  private teamCoords: [number, number] = [this.COMMUNE_FES.lng, this.COMMUNE_FES.lat]; // [lng, lat]

  teamMeta = computed(() => {
    const key = this.teamKey();
    const found = FIELD_TEAMS.find(t => t.id === key) || FIELD_TEAMS[0];
    return {
      ...found,
      serviceLabel: SERVICE_CONFIG[found.service].label
    };
  });

  filteredMissions = computed(() => {
    const f = this.statusFilter();
    return this.missions().filter(m => (f === 'ALL' ? true : m.status === f));
  });

  kpis = computed(() => {
    const list = this.missions();
    return {
      total: list.length,
      inProgress: list.filter(m => m.status === 'EN_COURS').length,
      resolved: list.filter(m => m.status === 'RESOLU').length,
      membersCount: this.members().length
    };
  });

  ngOnInit(): void {
    if (typeof window === 'undefined') return;

    const token = localStorage.getItem('token');
    const userStr = localStorage.getItem('currentUser');
    if (!token || !userStr) {
      this.router.navigate(['/login']);
      return;
    }

    try {
      const user = JSON.parse(userStr);
      if (user.role !== 'EQUIPE_TERRAIN' && user.role !== 'MEMBRE_EQUIPE') {
        this.router.navigate([user.role === 'CHEF_SERVICE' ? '/chef/dashboard' : '/login']);
        return;
      }
      this.currentUser.set(user);
      this.teamKey.set(this.resolveTeamKey(user));
    } catch {
      this.router.navigate(['/login']);
      return;
    }

    this.useCurrentLocation(true);
    this.loadDashboardData();
  }

  ngOnDestroy(): void {
    this.destroyMap();
  }

  useCurrentLocation(silent = false): void {
    if (typeof window === 'undefined' || !navigator?.geolocation) {
      if (!silent) {
        this.triggerToast('Géolocalisation non supportée sur ce navigateur', 'info');
      }
      return;
    }

    this.locating.set(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));

        this.teamCoords = [lng, lat];
        this.currentOrigin.set({
          label: 'Position actuelle (GPS)',
          lat,
          lng
        });
        this.locating.set(false);

        const mission = this.selectedMission();
        if (mission) {
          this.updateFallbackDistance(mission);
          void this.renderMissionRoute(mission);
        }

        if (!silent) {
          this.triggerToast('Point de départ mis à jour avec votre position actuelle', 'success');
        }
      },
      () => {
        this.locating.set(false);
        this.teamCoords = [this.COMMUNE_FES.lng, this.COMMUNE_FES.lat];
        this.currentOrigin.set({ ...this.COMMUNE_FES });

        const mission = this.selectedMission();
        if (mission) {
          this.updateFallbackDistance(mission);
          void this.renderMissionRoute(mission);
        }

        if (!silent) {
          this.triggerToast(
            'GPS indisponible ou refusé — repli sur Commune de Fès',
            'info'
          );
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 8000,
        maximumAge: 15000
      }
    );
  }

  private resolveTeamKey(user: any): TeamKey {
    const raw = `${user.teamKey || ''} ${user.serviceName || ''} ${user.email || ''}`.toUpperCase();
    if (raw.includes('EAU') && !raw.includes('ELECTRICIT')) {
      return 'EQUIPE_EAU';
    }
    if (raw.includes('EQUIPE_ELECTRICITE') || raw.includes('UTILIT') || raw.includes('ELECTRICIT') || raw.includes('EAU')) {
      return 'EQUIPE_ELECTRICITE';
    }
    if (raw.includes('EQUIPE_NADAFA') || raw.includes('NADAFA') || raw.includes('PROPRET')) {
      return 'EQUIPE_NADAFA';
    }
    return 'EQUIPE_INFRASTRUCTURE';
  }

  loadDashboardData(): void {
    this.loading.set(true);
    const key = this.teamKey();

    this.fieldTeamService.getMembers(key).subscribe({
      next: (list) => {
        const items = Array.isArray(list) ? list : [];
        this.members.set(items);
        this.selectedMemberIds.set(items.map(m => m.id));
        if (this.agentsCount() == null) {
          this.agentsCount.set(items.length);
        }
      },
      error: () => this.members.set([])
    });

    this.fieldTeamService.getMissions(key).subscribe({
      next: (list) => {
        const items = Array.isArray(list) ? list : [];
        this.missions.set(items);
        this.loading.set(false);

        const active = items.find(m => m.status === 'EN_COURS') || items[0] || null;
        if (active) {
          this.selectMission(active);
        }
      },
      error: () => this.loading.set(false)
    });
  }

  selectMission(mission: ServiceIncident): void {
    this.selectedMission.set(mission);
    this.resolutionNote.set(mission.resolutionNote || '');
    this.interventionSummary.set((mission as any).interventionSummary || '');
    this.actualCostMad.set((mission as any).actualCostMad ?? null);
    this.agentsCount.set((mission as any).agentsCount ?? this.selectedMemberIds().length);
    this.materialsUsed.set(Array.isArray((mission as any).materialsUsed) ? [...(mission as any).materialsUsed] : []);
    this.selectedPhoto.set(null);
    this.photoPreviewUrl.set(null);
    this.updateFallbackDistance(mission);

    setTimeout(() => {
      void this.renderMissionRoute(mission);
    }, 60);
  }

  getMissionPhotoUrl(mission: ServiceIncident): string {
    const raw = (mission.resolutionPhotoUrl || mission.photoUrl || '').trim();
    if (!raw) return this.fallbackPhoto;
    if (raw.startsWith('http://') || raw.startsWith('https://') || raw.startsWith('data:')) {
      return raw;
    }
    return `http://localhost:8080${raw.startsWith('/') ? '' : '/'}${raw}`;
  }

  onImgError(event: Event): void {
    const img = event.target as HTMLImageElement;
    if (img && img.src !== this.fallbackPhoto) {
      img.src = this.fallbackPhoto;
    }
  }

  private calculateHaversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const R = 6371;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  private updateFallbackDistance(mission: ServiceIncident): void {
    const [originLng, originLat] = this.teamCoords;
    const destLat = Number(mission.latitude);
    const destLng = Number(mission.longitude);
    if (Number.isNaN(destLat) || Number.isNaN(destLng)) {
      this.routeInfo.set(null);
      return;
    }
    const km = this.calculateHaversineKm(originLat, originLng, destLat, destLng);
    this.routeInfo.set({
      distanceKm: km.toFixed(1),
      durationMin: Math.max(1, Math.round((km / 25) * 60))
    });
  }

  toggleMemberSelection(memberId: number): void {
    this.selectedMemberIds.update(ids => {
      const next = ids.includes(memberId) ? ids.filter(id => id !== memberId) : [...ids, memberId];
      this.agentsCount.set(next.length);
      return next;
    });
  }

  addNewMember(): void {
    const fullName = this.newMemberName().trim();
    const roleTitle = this.newMemberRole().trim() || 'Agent terrain';
    if (!fullName) {
      this.triggerToast('Veuillez saisir le nom complet du membre', 'info');
      return;
    }

    this.fieldTeamService
      .addMember(this.teamKey(), {
        fullName,
        roleTitle,
        phone: this.newMemberPhone().trim() || undefined
      })
      .subscribe({
        next: (created) => {
          if (!created || created.id == null) {
            this.loadDashboardData();
          } else {
            this.members.update(list => [...list, created]);
            this.selectedMemberIds.update(ids => {
              const next = [...ids, created.id];
              this.agentsCount.set(next.length);
              return next;
            });
          }
          this.newMemberName.set('');
          this.newMemberRole.set('');
          this.newMemberPhone.set('');
          this.showAddMemberForm.set(false);
          this.triggerToast('Membre ajouté à l’équipe', 'success');
        },
        error: () => {
          this.triggerToast("Impossible d'ajouter le membre", 'info');
        }
      });
  }

  addMaterialRow(): void {
    const name = this.newMaterialName().trim();
    const quantity = Number(this.newMaterialQty() ?? 0);
    const unitCostMad = Number(this.newMaterialUnitCost() ?? 0);

    if (!name || quantity <= 0) {
      this.triggerToast('Renseignez le matériel et une quantité valide', 'info');
      return;
    }

    const row: MaterialUsedItem = { name, quantity, unitCostMad };
    this.materialsUsed.update(items => [...items, row]);

    const currentCost = this.actualCostMad() ?? 0;
    this.actualCostMad.set(Number((currentCost + quantity * unitCostMad).toFixed(2)));

    this.newMaterialName.set('');
    this.newMaterialQty.set(1);
    this.newMaterialUnitCost.set(0);
  }

  removeMaterialRow(index: number): void {
    const removed = this.materialsUsed()[index];
    this.materialsUsed.update(items => items.filter((_, i) => i !== index));

    if (removed && this.actualCostMad() != null) {
      const nextCost = Math.max(
        0,
        Number(((this.actualCostMad() ?? 0) - removed.quantity * removed.unitCostMad).toFixed(2))
      );
      this.actualCostMad.set(nextCost);
    }
  }

  private buildFormattedReport(): string {
    const note = this.resolutionNote().trim();
    const summary = this.interventionSummary().trim();
    const cost = this.actualCostMad() ?? 0;
    const agents = this.agentsCount() ?? this.selectedMemberIds().length;
    const materials = this.materialsUsed();

    const materialsText = materials.length
      ? materials
          .map(m => `- ${m.name} : x${m.quantity} (${m.unitCostMad} MAD/u)`)
          .join('\n')
      : '- Aucun matériel saisi';

    return [
      note,
      summary ? `Résumé de l'action : ${summary}` : null,
      `Nombre d'agents sur place : ${agents}`,
      `Coût total : ${cost} MAD`,
      `Matériels utilisés :\n${materialsText}`
    ]
      .filter(Boolean)
      .join('\n');
  }

  onPhotoSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;
    const file = input.files[0];
    this.selectedPhoto.set(file);

    const reader = new FileReader();
    reader.onload = () => this.photoPreviewUrl.set(reader.result as string);
    reader.readAsDataURL(file);
  }

  submitResolutionReport(): void {
    const mission = this.selectedMission();
    const photo = this.selectedPhoto();
    const note = this.resolutionNote().trim();

    if (!mission || !note || !photo) {
      this.triggerToast('Veuillez rédiger le rapport et joindre la photo après résolution', 'info');
      return;
    }

    const participants = this.members()
      .filter(m => this.selectedMemberIds().includes(m.id))
      .map(m => `${m.fullName} (${m.roleTitle})`)
      .join(', ');

    const fullNote = this.buildFormattedReport();
    const metadata = {
      actualCostMad: this.actualCostMad() ?? 0,
      agentsCount: this.agentsCount() ?? this.selectedMemberIds().length,
      interventionSummary: this.interventionSummary().trim() || note,
      materialsUsed: this.materialsUsed()
    };

    this.submitting.set(true);
    (this.fieldTeamService.resolveMission as any)(
      mission.id,
      fullNote,
      photo,
      participants,
      metadata
    ).subscribe({
      next: (updated: ServiceIncident) => {
        const finalPhoto = updated.resolutionPhotoUrl || updated.photoUrl;
        this.missions.update(list =>
          list.map(m =>
            m.id === updated.id
              ? {
                  ...m,
                  ...updated,
                  ...metadata,
                  status: 'RESOLU',
                  photoUrl: finalPhoto,
                  resolutionPhotoUrl: finalPhoto
                }
              : m
          )
        );
        const refreshed = this.missions().find(m => m.id === updated.id) || null;
        this.selectedMission.set(refreshed);
        this.submitting.set(false);
        this.triggerToast('Rapport envoyé au Chef de Service — Incident marqué Résolu', 'success');
      },
      error: () => {
        this.submitting.set(false);
        this.triggerToast("Erreur lors de l'envoi du rapport de clôture", 'info');
      }
    });
  }

  getGoogleMapsDirectionsUrl(lat: number, lng: number): string {
    const [originLng, originLat] = this.teamCoords;
    return `https://www.google.com/maps/dir/?api=1&origin=${originLat},${originLng}&destination=${lat},${lng}`;
  }

  private destroyMap(): void {
    this.markers.forEach(m => m.remove());
    this.markers = [];
    if (this.map) {
      this.map.remove();
      this.map = null;
    }
  }

  private async renderMissionRoute(mission: ServiceIncident): Promise<void> {
    if (typeof window === 'undefined') return;
    const container = document.getElementById('field-team-route-map');
    if (!container) return;

    const rawLat = String(mission.latitude ?? '').replace(',', '.');
    const rawLng = String(mission.longitude ?? '').replace(',', '.');
    const destLat = Number(rawLat);
    const destLng = Number(rawLng);

    if (!Number.isFinite(destLat) || !Number.isFinite(destLng)) {
      console.warn('Coordonnées invalides :', mission.latitude, mission.longitude);
      return;
    }

    const originCoords: [number, number] = [
      Number(this.teamCoords[0]),
      Number(this.teamCoords[1])
    ];
    const destCoords: [number, number] = [destLng, destLat];

    this.destroyMap();

    const mod = await import('maplibre-gl');
    this.maplibregl = (mod as any).default || mod;

    this.map = new this.maplibregl.Map({
      container: 'field-team-route-map',
      style: {
        version: 8,
        sources: {
          'osm-tiles': {
            type: 'raster',
            tiles: ['https://a.tile.openstreetmap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
            attribution: '© OpenStreetMap'
          }
        },
        layers: [
          {
            id: 'osm-layer',
            type: 'raster',
            source: 'osm-tiles',
            minzoom: 0,
            maxzoom: 22
          }
        ]
      },
      center: originCoords,
      zoom: 13
    });

    this.map.addControl(new this.maplibregl.NavigationControl(), 'top-right');

    let drawn = false;

    const drawAll = async () => {
      if (!this.map || drawn) return;
      drawn = true;

      this.markers.forEach(m => m.remove());
      this.markers = [];

      const originLabel = this.currentOrigin().label;

      // Marqueur Départ (Bleu)
      const teamEl = document.createElement('div');
      teamEl.style.width = '18px';
      teamEl.style.height = '18px';
      teamEl.style.borderRadius = '50%';
      teamEl.style.backgroundColor = '#0284c7';
      teamEl.style.border = '3px solid #ffffff';
      teamEl.style.boxShadow = '0 0 8px rgba(0,0,0,0.5)';

      this.markers.push(
        new this.maplibregl.Marker({ element: teamEl })
          .setLngLat(originCoords)
          .setPopup(new this.maplibregl.Popup({ offset: 12 }).setText(`Départ : ${originLabel}`))
          .addTo(this.map)
      );

      // Marqueur Arrivée (Rouge - Incident)
      const incEl = document.createElement('div');
      incEl.style.width = '20px';
      incEl.style.height = '20px';
      incEl.style.borderRadius = '50%';
      incEl.style.backgroundColor = '#dc2626';
      incEl.style.border = '3px solid #ffffff';
      incEl.style.boxShadow = '0 0 8px rgba(0,0,0,0.5)';

      const missionLabel =
        (mission as any).address ||
        (mission as any).adresse ||
        `Incident #${mission.id}`;

      this.markers.push(
        new this.maplibregl.Marker({ element: incEl })
          .setLngLat(destCoords)
          .setPopup(new this.maplibregl.Popup({ offset: 12 }).setText(`Arrivée : ${missionLabel}`))
          .addTo(this.map)
      );

      // Coordonnées de la ligne : OSRM si disponible, sinon ligne directe
      let lineCoords: [number, number][] = [originCoords, destCoords];

      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3000);
        const url = `https://router.project-osrm.org/route/v1/driving/${originCoords[0]},${originCoords[1]};${destCoords[0]},${destCoords[1]}?overview=full&geometries=geojson`;
        const res = await fetch(url, { signal: controller.signal });
        clearTimeout(timer);

        if (res.ok) {
          const data = await res.json();
          const route = data?.routes?.[0];
          const coords = route?.geometry?.coordinates;
          if (Array.isArray(coords) && coords.length >= 2) {
            lineCoords = coords;
            this.routeInfo.set({
              distanceKm: (route.distance / 1000).toFixed(1),
              durationMin: Math.max(1, Math.round(route.duration / 60))
            });
          } else {
            this.updateFallbackDistance(mission);
          }
        } else {
          this.updateFallbackDistance(mission);
        }
      } catch {
        this.updateFallbackDistance(mission);
      }

      if (!this.map) return;

      const geojson: any = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates: lineCoords
            }
          }
        ]
      };

      if (this.map.getLayer('route-line-layer')) {
        this.map.removeLayer('route-line-layer');
      }
      if (this.map.getSource('route-line')) {
        this.map.removeSource('route-line');
      }

      this.map.addSource('route-line', {
        type: 'geojson',
        data: geojson
      });

      this.map.addLayer({
        id: 'route-line-layer',
        type: 'line',
        source: 'route-line',
        layout: {
          'line-join': 'round',
          'line-cap': 'round'
        },
        paint: {
          'line-color': '#2563eb',
          'line-width': 6,
          'line-opacity': 1
        }
      });

      const bounds = new this.maplibregl.LngLatBounds()
        .extend(originCoords)
        .extend(destCoords);

      this.map.fitBounds(bounds, { padding: 60, maxZoom: 15, duration: 300 });
      this.map.resize();
    };

    this.map.once('load', () => void drawAll());
    this.map.once('styledata', () => void drawAll());
    setTimeout(() => void drawAll(), 500);
  }

  getUserInitials(): string {
    const p = this.currentUser().prenom?.[0] || 'E';
    const n = this.currentUser().nom?.[0] || 'T';
    return (p + n).toUpperCase();
  }

  logout(): void {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('token');
      localStorage.removeItem('currentUser');
    }
    this.router.navigate(['/login']);
  }

  private triggerToast(message: string, type: 'success' | 'info' = 'success'): void {
    this.toast.set({ message, type });
    setTimeout(() => {
      if (this.toast()?.message === message) this.toast.set(null);
    }, 3500);
  }
}