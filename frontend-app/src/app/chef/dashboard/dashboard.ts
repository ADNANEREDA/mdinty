import {
  Component,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  signal
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ChefService } from './chef.service';
import {
  FES_DISTRICTS,
  FIELD_TEAMS,
  IncidentSortKey,
  IncidentStatus,
  ProposalRoutingQueue,
  ProposalStatus,
  SERVICE_CONFIG,
  ServiceIncident,
  ServiceKey,
  ServiceProposal,
  TeamKey,
  detectFesDistrict,
  getCategoryFrenchLabel,
  getProposalStatusFrenchLabel,
  getStatusFrenchLabel,
  getThemeFrenchLabel,
  mapCategoryToService
} from './chef.model';

export type ChefQueueTab = 'ACTIVE' | 'TO_VERIFY' | 'SPAM';
export type ProposalSortKey = 'RAG' | 'VOTES';
export type ProposalDecisionFilter = 'ALL' | 'EN_EXAMEN' | 'APPROUVEE' | 'PLANIFIEE' | 'ANNULEE';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss'
})
export class Dashboard implements OnInit, OnDestroy {
  private chefService = inject(ChefService);
  private router = inject(Router);

  readonly fallbackPhoto =
    'https://images.unsplash.com/photo-1515162816999-a0c47dc192f7?w=800';

  readonly categoryLabel = getCategoryFrenchLabel;
  readonly statusLabel = getStatusFrenchLabel;
  readonly proposalStatusLabel = getProposalStatusFrenchLabel;
  readonly themeLabel = getThemeFrenchLabel;
  readonly detectFesDistrict = detectFesDistrict;

  currentUser = signal<{
    id?: number;
    prenom?: string;
    nom?: string;
    email?: string;
    role?: string;
    serviceName?: string;
  }>({});

  chefServiceKey = signal<ServiceKey>('ELECTRICITY_WATER');
  viewMode = signal<'GRID' | 'MAP' | 'STATS'>('GRID');
  queueTab = signal<ChefQueueTab>('ACTIVE');
  proposalQueueTab = signal<ProposalRoutingQueue>('ELIGIBLE');
  proposalDecisionFilter = signal<ProposalDecisionFilter>('ALL');
  statusFilter = signal<IncidentStatus | 'ALL' | 'URGENT'>('ALL');
  sortBy = signal<IncidentSortKey>('URGENCY');
  proposalSortMode = signal<ProposalSortKey>('RAG');
  searchQuery = signal('');

  incidents = signal<ServiceIncident[]>([]);
  proposals = signal<ServiceProposal[]>([]);
  loading = signal(false);

  selectedIncident = signal<ServiceIncident | null>(null);
  selectedProposal = signal<ServiceProposal | null>(null);

  // État Override Humain (Palier 4)
  overrideQueue = signal<ProposalRoutingQueue>('ELIGIBLE');
  overrideManualScore = signal<number | null>(null);
  overrideReason = signal<string>('');
  overrideSubmitting = signal<boolean>(false);

  showTreatmentPanel = signal(false);

  toast = signal<{ message: string; type: 'success' | 'info' } | null>(null);

  selectedTeams: Record<number, TeamKey> = {};
  readonly serviceConfig = SERVICE_CONFIG;

  private map: any = null;
  private maplibregl: any = null;
  private markers: any[] = [];
  private onWindowResize = (): void => {
    if (this.map) this.map.resize();
  };

  availableTeams = computed(() => {
    const current = this.chefServiceKey();
    if (current === 'PROPOSALS') return [];
    return FIELD_TEAMS.filter(t => t.service === current);
  });

  serviceIncidents = computed(() => {
    const svc = this.chefServiceKey();
    if (svc === 'PROPOSALS') return [];
    const now = Date.now();

    return this.incidents()
      .filter(inc => mapCategoryToService(inc.category) === svc)
      .map(inc => {
        const status = (inc.status as IncidentStatus) || 'EN_ATTENTE';
        const aiStatus = (inc.aiStatus || '').toUpperCase().trim();
        const isSpam = aiStatus === 'SPAM';

        const createdMs = inc.createdAt ? new Date(inc.createdAt).getTime() : now;
        const hoursElapsed = (now - createdMs) / (1000 * 60 * 60);
        const isSlaBreached = !isSpam && status === 'EN_ATTENTE' && hoursElapsed > 48;

        const aiSev = (inc.aiSeverity || inc.aiSeverityLabel || '').toUpperCase().trim();
        const aiScore = inc.aiSeverityScore ?? 0;
        const pScore = inc.priorityScore;

        const isCritique =
          !isSpam &&
          status !== 'RESOLU' &&
          (aiSev === 'CRITIQUE' ||
            aiSev === 'URGENTE' ||
            (typeof pScore === 'number' && pScore >= 10) ||
            aiScore >= 0.8 ||
            isSlaBreached ||
            (inc.upvotes ?? 0) >= 5);

        const isEleve =
          !isSpam &&
          !isCritique &&
          status !== 'RESOLU' &&
          (aiSev === 'ELEVE' ||
            aiSev === 'ELEVEE' ||
            (typeof pScore === 'number' && pScore >= 6) ||
            aiScore >= 0.55 ||
            (inc.upvotes ?? 0) >= 3);

        let urgencyReason = '';
        if (isSpam) {
          urgencyReason = '';
        } else if (
          aiSev === 'CRITIQUE' ||
          aiSev === 'URGENTE' ||
          (typeof pScore === 'number' && pScore >= 10) ||
          aiScore >= 0.8
        ) {
          urgencyReason = typeof pScore === 'number' ? `Priorité IA (${pScore})` : 'Gravité Critique (CV)';
        } else if (isSlaBreached) {
          urgencyReason = 'SLA > 48h dépassé';
        } else if ((inc.upvotes ?? 0) >= 5) {
          urgencyReason = `${inc.upvotes} soutiens citoyens`;
        } else if (isEleve) {
          urgencyReason = 'Priorité élevée';
        }

        return {
          ...inc,
          status,
          aiStatus: inc.aiStatus ?? null,
          aiSeverity: inc.aiSeverity ?? null,
          priorityScore: inc.priorityScore ?? null,
          aiReason: inc.aiReason ?? null,
          aiConfidence: inc.aiConfidence ?? null,
          aiCategoryConsistent: inc.aiCategoryConsistent ?? null,
          duplicateCount: inc.duplicateCount ?? null,
          parentIncidentId: inc.parentIncidentId ?? null,
          isSlaBreached,
          isUrgent: isCritique || isEleve,
          urgencyLevel: isCritique ? ('CRITIQUE' as const) : isEleve ? ('ELEVE' as const) : ('NORMAL' as const),
          urgencyReason,
          dateLabel: this.formatDateTime(inc.createdAt),
          assignedAtLabel: inc.assignedAt ? this.formatDateTime(inc.assignedAt) : undefined,
          resolvedAtLabel: inc.resolvedAt ? this.formatDateTime(inc.resolvedAt) : undefined
        };
      });
  });

  activeServiceIncidents = computed(() =>
    this.serviceIncidents().filter(inc => {
      const aiSt = (inc.aiStatus || '').toUpperCase().trim();
      return aiSt !== 'SPAM' && aiSt !== 'A_VERIFIER' && aiSt !== 'DOUBLON';
    })
  );

  toVerifyIncidents = computed(() =>
    this.serviceIncidents().filter(
      inc => (inc.aiStatus || '').toUpperCase().trim() === 'A_VERIFIER'
    )
  );

  spamIncidents = computed(() =>
    this.serviceIncidents().filter(
      inc => (inc.aiStatus || '').toUpperCase().trim() === 'SPAM'
    )
  );

  filteredIncidents = computed(() => {
    const tab = this.queueTab();
    const st = this.statusFilter();
    const sort = this.sortBy();
    const q = this.searchQuery().toLowerCase().trim();

    const baseList =
      tab === 'SPAM'
        ? this.spamIncidents()
        : tab === 'TO_VERIFY'
        ? this.toVerifyIncidents()
        : this.activeServiceIncidents();

    const filtered = baseList.filter(inc => {
      const matchStatus =
        tab !== 'ACTIVE'
          ? true
          : st === 'ALL'
          ? true
          : st === 'URGENT'
          ? Boolean(inc.isUrgent)
          : inc.status === st;

      const matchSearch =
        !q ||
        (inc.title || '').toLowerCase().includes(q) ||
        (inc.address || '').toLowerCase().includes(q) ||
        (inc.description || '').toLowerCase().includes(q) ||
        (inc.aiReason || '').toLowerCase().includes(q) ||
        getCategoryFrenchLabel(inc.category).toLowerCase().includes(q);

      return matchStatus && matchSearch;
    });

    return [...filtered].sort((a, b) => {
      if (sort === 'VOTES') {
        return (b.upvotes ?? 0) - (a.upvotes ?? 0);
      }
      if (sort === 'RECENT') {
        return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
      }

      const isSpamA = (a.aiStatus || '').toUpperCase() === 'SPAM';
      const isSpamB = (b.aiStatus || '').toUpperCase() === 'SPAM';
      if (isSpamA !== isSpamB) return isSpamA ? 1 : -1;

      const scoreA = a.priorityScore ?? -1;
      const scoreB = b.priorityScore ?? -1;
      if (scoreB !== scoreA) return scoreB - scoreA;

      const weight = (x: ServiceIncident) =>
        x.urgencyLevel === 'CRITIQUE' ? 3 : x.urgencyLevel === 'ELEVE' ? 2 : 1;
      const diff = weight(b) - weight(a);
      if (diff !== 0) return diff;
      return (b.upvotes ?? 0) - (a.upvotes ?? 0);
    });
  });

  kpis = computed(() => {
    const list = this.activeServiceIncidents();
    const resolvedWithDates = list.filter(i => i.status === 'RESOLU' && i.createdAt && i.resolvedAt);

    let mttrLabel = '—';
    if (resolvedWithDates.length > 0) {
      const totalHours = resolvedWithDates.reduce((acc, item) => {
        const start = new Date(item.createdAt!).getTime();
        const end = new Date(item.resolvedAt!).getTime();
        return acc + Math.max(0.5, (end - start) / (1000 * 60 * 60));
      }, 0);
      const avgHours = totalHours / resolvedWithDates.length;
      mttrLabel =
        avgHours < 24
          ? `${avgHours.toFixed(1)} h`
          : `${(avgHours / 24).toFixed(1)} j`;
    }

    return {
      total: list.length,
      pending: list.filter(i => i.status === 'EN_ATTENTE').length,
      inProgress: list.filter(i => i.status === 'EN_COURS').length,
      resolved: list.filter(i => i.status === 'RESOLU').length,
      urgent: list.filter(i => i.isUrgent).length,
      mttr: mttrLabel,
      resolutionRate:
        list.length > 0
          ? Math.round((list.filter(i => i.status === 'RESOLU').length / list.length) * 100)
          : 0
    };
  });

  districtStats = computed(() => {
    const list = this.activeServiceIncidents();
    const total = list.length || 1;
    const counts: Record<string, { total: number; resolved: number; urgent: number }> = {};

    for (const d of FES_DISTRICTS) {
      counts[d] = { total: 0, resolved: 0, urgent: 0 };
    }

    for (const inc of list) {
      const district = detectFesDistrict(inc.address);
      if (!counts[district]) counts[district] = { total: 0, resolved: 0, urgent: 0 };
      counts[district].total++;
      if (inc.status === 'RESOLU') counts[district].resolved++;
      if (inc.isUrgent) counts[district].urgent++;
    }

    return Object.entries(counts)
      .filter(([, v]) => v.total > 0)
      .map(([name, v]) => ({
        name,
        total: v.total,
        resolved: v.resolved,
        urgent: v.urgent,
        percent: Math.round((v.total / total) * 100)
      }))
      .sort((a, b) => b.total - a.total);
  });

  sortedProposals = computed(() => {
    const q = this.searchQuery().toLowerCase().trim();
    const mode = this.proposalSortMode();

    const filtered = [...this.proposals()].filter(
      p =>
        !q ||
        (p.title || '').toLowerCase().includes(q) ||
        (p.address || '').toLowerCase().includes(q) ||
        getThemeFrenchLabel(p.theme).toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q) ||
        (p.matchedHolidayName || '').toLowerCase().includes(q) ||
        (p.ragReason || '').toLowerCase().includes(q)
    );

    const ordered = filtered.sort((a, b) => {
      const isSpamA = (a.routingQueue || '').toUpperCase() === 'SPAM';
      const isSpamB = (b.routingQueue || '').toUpperCase() === 'SPAM';
      if (isSpamA !== isSpamB) return isSpamA ? 1 : -1;

      if (mode === 'RAG') {
        const rankA = a.rank ?? Number.MAX_SAFE_INTEGER;
        const rankB = b.rank ?? Number.MAX_SAFE_INTEGER;
        if (rankA !== rankB) return rankA - rankB;

        const scoreA = this.getEffectiveProposalScore(a) ?? -1;
        const scoreB = this.getEffectiveProposalScore(b) ?? -1;
        if (scoreA !== scoreB) return scoreB - scoreA;
      }
      return (b.votes ?? 0) - (a.votes ?? 0);
    });

    return ordered.map((p, idx) => ({
      ...p,
      routingQueue: (p.routingQueue as ProposalRoutingQueue) || 'ELIGIBLE',
      rank:
        (p.routingQueue || '').toUpperCase() === 'SPAM'
          ? null
          : mode === 'RAG'
          ? (p.rank ?? idx + 1)
          : (idx + 1),
      status: (p.status as ProposalStatus) || 'EN_EXAMEN',
      dateLabel: this.formatDateTime(p.createdAt)
    }));
  });

  eligibleProposals = computed(() =>
    this.sortedProposals().filter(p => (p.routingQueue || 'ELIGIBLE').toUpperCase() === 'ELIGIBLE')
  );

  reviewProposals = computed(() =>
    this.sortedProposals().filter(p => (p.routingQueue || '').toUpperCase() === 'NEEDS_REVIEW')
  );

  spamProposals = computed(() =>
    this.sortedProposals().filter(p => (p.routingQueue || '').toUpperCase() === 'SPAM')
  );

  proposalDecisionStats = computed(() => {
    const base =
      this.proposalQueueTab() === 'NEEDS_REVIEW'
        ? this.reviewProposals()
        : this.proposalQueueTab() === 'SPAM'
        ? this.spamProposals()
        : this.eligibleProposals();

    const norm = (s?: string) => (s || 'EN_EXAMEN').toUpperCase().trim();
    return {
      total: base.length,
      inReview: base.filter(p => norm(p.status) === 'EN_EXAMEN').length,
      approved: base.filter(p => norm(p.status) === 'APPROUVEE').length,
      planned: base.filter(p => norm(p.status) === 'PLANIFIEE').length,
      cancelled: base.filter(p => ['ANNULEE', 'REJETEE'].includes(norm(p.status))).length
    };
  });

  filteredProposals = computed(() => {
    const queueList =
      this.proposalQueueTab() === 'NEEDS_REVIEW'
        ? this.reviewProposals()
        : this.proposalQueueTab() === 'SPAM'
        ? this.spamProposals()
        : this.eligibleProposals();

    const df = this.proposalDecisionFilter();
    if (df === 'ALL') return queueList;

    return queueList.filter(p => {
      const s = (p.status || 'EN_EXAMEN').toUpperCase().trim();
      if (df === 'ANNULEE') return s === 'ANNULEE' || s === 'REJETEE';
      return s === df;
    });
  });

  constructor() {
    effect(() => {
      const list = this.filteredIncidents();
      const mode = this.viewMode();
      if (mode === 'MAP' && this.map) {
        this.refreshMarkers(list);
      }
    });
  }

  ngOnInit(): void {
    if (typeof window === 'undefined') return;
    window.addEventListener('resize', this.onWindowResize);

    const token = localStorage.getItem('token');
    const userStr = localStorage.getItem('currentUser');
    if (!token || !userStr) {
      this.router.navigate(['/login']);
      return;
    }

    try {
      const user = JSON.parse(userStr);
      if (user.role !== 'CHEF_SERVICE') {
        this.router.navigate([user.role === 'CITOYEN' ? '/citizen/dashboard' : '/login']);
        return;
      }
      this.currentUser.set(user);
      this.chefServiceKey.set(this.detectServiceFromName(user.serviceName));
    } catch {
      this.router.navigate(['/login']);
      return;
    }

    this.loadData();
  }

  ngOnDestroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.onWindowResize);
    }
    this.destroyMap();
  }

  private formatDateTime(iso?: string): string {
    if (!iso) return "Aujourd'hui";
    const d = new Date(iso);
    return d.toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  private detectServiceFromName(serviceName?: string): ServiceKey {
    const s = (serviceName || '').toLowerCase();
    if (s.includes('propos') || s.includes('activit')) return 'PROPOSALS';
    if (
      s.includes('nadafa') ||
      s.includes('propret') ||
      s.includes('clean') ||
      s.includes('déchet') ||
      s.includes('dechet')
    ) {
      return 'URBAN_CLEANLINESS';
    }
    if (s.includes('infra') || s.includes('voirie') || s.includes('route')) {
      return 'INFRASTRUCTURE';
    }
    return 'ELECTRICITY_WATER';
  }

  setViewMode(mode: 'GRID' | 'MAP' | 'STATS'): void {
    this.viewMode.set(mode);
    if (mode === 'MAP') {
      setTimeout(() => this.initMap(), 120);
    } else {
      this.destroyMap();
    }
  }

  private destroyMap(): void {
    this.markers.forEach(m => m.remove());
    this.markers = [];
    if (this.map) {
      this.map.remove();
      this.map = null;
    }
  }

  private async initMap(): Promise<void> {
    if (this.map || typeof window === 'undefined') return;
    if (!document.getElementById('chef-maplibre-container')) return;

    const mod = await import('maplibre-gl');
    this.maplibregl = (mod as any).default || mod;

    this.map = new this.maplibregl.Map({
      container: 'chef-maplibre-container',
      style: {
        version: 8,
        sources: {
          'osm-tiles': {
            type: 'raster',
            tiles: [
              'https://a.tile.openstreetmap.org/{z}/{x}/{y}.png',
              'https://b.tile.openstreetmap.org/{z}/{x}/{y}.png',
              'https://c.tile.openstreetmap.org/{z}/{x}/{y}.png'
            ],
            tileSize: 256,
            attribution: '© OpenStreetMap'
          }
        },
        layers: [{ id: 'osm-layer', type: 'raster', source: 'osm-tiles' }]
      },
      center: [-5.0003, 34.0331],
      zoom: 12.5,
      maxBounds: [[-5.1500, 33.9000], [-4.8500, 34.1500]]
    });

    this.map.on('load', () => {
      this.map.resize();
      this.refreshMarkers(this.filteredIncidents());
    });
  }

  private refreshMarkers(items: ServiceIncident[]): void {
    if (!this.map || !this.maplibregl) return;
    this.markers.forEach(m => m.remove());
    this.markers = [];

    for (const inc of items) {
      if (typeof inc.latitude !== 'number' || typeof inc.longitude !== 'number') continue;

      const ringClass =
        inc.status === 'RESOLU'
          ? 'border-emerald-600'
          : inc.urgencyLevel === 'CRITIQUE'
          ? 'border-red-600 ring-2 ring-red-400'
          : inc.status === 'EN_COURS'
          ? 'border-sky-600'
          : 'border-amber-500';

      const el = document.createElement('div');
      el.className = `w-11 h-11 rounded-full overflow-hidden shadow-lg border-2 ${ringClass} bg-white cursor-pointer hover:scale-110 transition-transform`;
      el.innerHTML = `<img src="${inc.photoUrl || this.fallbackPhoto}" alt="Incident" onerror="this.src='${this.fallbackPhoto}'" class="w-full h-full object-cover" />`;
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        this.openIncidentDetails(inc);
      });

      const marker = new this.maplibregl.Marker({ element: el })
        .setLngLat([inc.longitude, inc.latitude])
        .addTo(this.map);

      this.markers.push(marker);
    }
  }

  loadData(): void {
    this.loading.set(true);
    const defaultTeam = this.availableTeams()[0]?.id;

    if (this.chefServiceKey() === 'PROPOSALS') {
      this.chefService.getRankedProposals().subscribe({
        next: (list) => {
          this.proposals.set(Array.isArray(list) ? list : []);
          if (this.selectedProposal()) {
            const refreshed = list.find(p => p.id === this.selectedProposal()!.id) || null;
            this.selectedProposal.set(refreshed);
            if (refreshed) this.syncOverrideForm(refreshed);
          }
          this.loading.set(false);
        },
        error: () => {
          this.chefService.getAllProposals().subscribe({
            next: (fallbackList) => {
              this.proposals.set(Array.isArray(fallbackList) ? fallbackList : []);
              this.loading.set(false);
            },
            error: () => this.loading.set(false)
          });
        }
      });
    } else {
      this.chefService.getAllIncidents().subscribe({
        next: (list) => {
          const items = Array.isArray(list) ? list : [];
          this.incidents.set(items);
          for (const inc of items) {
            if (!this.selectedTeams[inc.id] && defaultTeam) {
              this.selectedTeams[inc.id] = (inc.assignedTeam as TeamKey) || defaultTeam;
            }
          }
          if (this.selectedIncident()) {
            const updatedSelected =
              this.serviceIncidents().find(i => i.id === this.selectedIncident()!.id) || null;
            this.selectedIncident.set(updatedSelected);
          }
          this.loading.set(false);
          if (this.viewMode() === 'MAP') {
            setTimeout(() => this.initMap(), 80);
          }
        },
        error: () => this.loading.set(false)
      });
    }
  }

  refreshData(): void {
    this.loadData();
    this.triggerToast('Données actualisées', 'info');
  }

  getGoogleMapsUrl(lat: number, lng: number): string {
    return `https://www.google.com/maps?q=${lat},${lng}`;
  }

  openIncidentDetails(inc: ServiceIncident, event?: Event, openTreatment = false): void {
    event?.stopPropagation();
    this.selectedProposal.set(null);
    if (!this.selectedTeams[inc.id] && this.availableTeams()[0]) {
      this.selectedTeams[inc.id] = (inc.assignedTeam as TeamKey) || this.availableTeams()[0].id;
    }
    this.showTreatmentPanel.set(openTreatment || Boolean(inc.resolutionNote || inc.resolutionPhotoUrl));
    this.selectedIncident.set(inc);
  }

  toggleTreatmentPanel(): void {
    this.showTreatmentPanel.update(v => !v);
  }

  openProposalDetails(prop: ServiceProposal, event?: Event): void {
    event?.stopPropagation();
    this.selectedIncident.set(null);
    this.selectedProposal.set(prop);
    this.syncOverrideForm(prop);
  }

  private syncOverrideForm(prop: ServiceProposal): void {
    const q = (prop.routingQueue || 'ELIGIBLE').toUpperCase() as ProposalRoutingQueue;
    this.overrideQueue.set(['ELIGIBLE', 'NEEDS_REVIEW', 'SPAM'].includes(q) ? q : 'ELIGIBLE');
    this.overrideManualScore.set(
      prop.manualScore !== null && prop.manualScore !== undefined
        ? prop.manualScore
        : (prop.ragScore ?? null)
    );
    this.overrideReason.set(prop.humanOverrideReason || '');
  }

  closeDetails(): void {
    this.selectedIncident.set(null);
    this.selectedProposal.set(null);
    this.showTreatmentPanel.set(false);
    this.overrideReason.set('');
  }

  getEffectiveProposalScore(prop: ServiceProposal): number | null {
    if (prop.manualScore !== null && prop.manualScore !== undefined) {
      return prop.manualScore;
    }
    if (prop.ragScore !== null && prop.ragScore !== undefined) {
      return prop.ragScore;
    }
    return null;
  }

  getProposalCompliance(prop: ServiceProposal): string | null {
    return prop.complianceStatus || prop.eligibilityStatus || null;
  }

  isProposalDecisionLocked(prop: ServiceProposal): boolean {
    const s = (prop.status || 'EN_EXAMEN').toUpperCase().trim();
    return s === 'PLANIFIEE' || s === 'APPROUVEE' || s === 'ANNULEE' || s === 'REJETEE';
  }

  isDecisionButtonDisabled(prop: ServiceProposal, targetStatus: ProposalStatus | string): boolean {
    const current = (prop.status || 'EN_EXAMEN').toUpperCase().trim();
    const target = (targetStatus || '').toUpperCase().trim();
    if (current === target) return true;
    return this.isProposalDecisionLocked(prop);
  }

  submitHumanOverride(proposalId: number, event?: Event): void {
    event?.stopPropagation();
    const reason = this.overrideReason().trim();
    if (!reason) {
      this.triggerToast('Veuillez saisir un motif obligatoire pour l’override humain', 'info');
      return;
    }
    if (this.overrideSubmitting()) return;

    this.overrideSubmitting.set(true);
    const u = this.currentUser();
    const reviewer = `${u.prenom || ''} ${u.nom || ''}`.trim() || u.email || 'Chef de service';

    this.chefService
      .overrideProposalDecision(proposalId, {
        routingQueue: this.overrideQueue(),
        manualScore: this.overrideManualScore(),
        reason,
        reviewedBy: reviewer
      })
      .subscribe({
        next: () => {
          this.overrideSubmitting.set(false);
          this.triggerToast('Décision humaine enregistrée (override)', 'success');
          this.loadData();
        },
        error: () => {
          this.overrideSubmitting.set(false);
          this.triggerToast("Erreur lors de l'enregistrement de l'override", 'info');
        }
      });
  }

  approveForTreatment(incidentId: number, event?: Event): void {
    event?.stopPropagation();
    const reason = 'Validé manuellement par le chef de service';

    this.chefService.updateIncidentAiStatus(incidentId, 'VALIDATED', reason).subscribe({
      next: (updated) => {
        this.incidents.update(list =>
          list.map(item =>
            item.id === incidentId
              ? {
                  ...item,
                  ...updated,
                  aiStatus: updated?.aiStatus || 'VALIDATED',
                  aiReason: updated?.aiReason || reason
                }
              : item
          )
        );
        if (this.selectedIncident()?.id === incidentId) {
          const refreshed = this.serviceIncidents().find(i => i.id === incidentId) || null;
          this.selectedIncident.set(refreshed);
        }
        this.triggerToast('Signalement envoyé vers la file de traitement', 'success');
      },
      error: () => this.triggerToast('Erreur lors de la validation du signalement', 'info')
    });
  }

  deleteIncident(incidentId: number, event?: Event): void {
    event?.stopPropagation();

    this.chefService.deleteIncident(incidentId).subscribe({
      next: () => {
        this.incidents.update(list => list.filter(item => item.id !== incidentId));
        if (this.selectedIncident()?.id === incidentId) {
          this.closeDetails();
        }
        this.triggerToast('Signalement supprimé définitivement', 'info');
      },
      error: () => this.triggerToast('Erreur lors de la suppression du signalement', 'info')
    });
  }

  validateAndResolve(incidentId: number, event?: Event): void {
    event?.stopPropagation();
    this.chefService.updateIncidentStatus(incidentId, 'RESOLU').subscribe({
      next: (updated) => {
        const nextStatus = (updated.status as IncidentStatus) || 'RESOLU';
        this.incidents.update(list =>
          list.map(item =>
            item.id === incidentId
              ? {
                  ...item,
                  status: nextStatus,
                  assignedAt: updated.assignedAt || item.assignedAt,
                  resolvedAt: updated.resolvedAt || item.resolvedAt || new Date().toISOString()
                }
              : item
          )
        );
        const refreshed = this.serviceIncidents().find(i => i.id === incidentId);
        if (refreshed && this.selectedIncident()?.id === incidentId) {
          this.selectedIncident.set(refreshed);
        }
        this.triggerToast('Traitement terrain validé — Incident marqué Résolu', 'success');
      },
      error: () => this.triggerToast('Erreur lors de la validation de résolution', 'info')
    });
  }

  assignTeam(incidentId: number, event?: Event): void {
    event?.stopPropagation();
    const teamId = this.selectedTeams[incidentId] || this.availableTeams()[0]?.id;
    const teamObj = FIELD_TEAMS.find(t => t.id === teamId);
    if (!teamObj) return;

    this.chefService.assignIncidentTeam(incidentId, teamObj.id, teamObj.label).subscribe({
      next: (updated) => {
        const nextTeam = updated.assignedTeam ?? teamObj.id;
        const nextTeamLabel = updated.assignedTeamLabel ?? teamObj.label;
        const nextStatus = (updated.status as IncidentStatus) || 'EN_COURS';

        this.incidents.update(list =>
          list.map(item =>
            item.id === incidentId
              ? {
                  ...item,
                  assignedTeam: nextTeam,
                  assignedTeamLabel: nextTeamLabel,
                  assignedAt: updated.assignedAt || item.assignedAt || new Date().toISOString(),
                  status: nextStatus
                }
              : item
          )
        );

        const refreshed = this.serviceIncidents().find(i => i.id === incidentId);
        if (refreshed && this.selectedIncident()?.id === incidentId) {
          this.selectedIncident.set(refreshed);
        }

        this.triggerToast(`Équipe affectée (${teamObj.label}) — Statut : En cours`, 'success');
      },
      error: () => this.triggerToast("Erreur lors de l'affectation de l'équipe", 'info')
    });
  }

  changeProposalStatus(proposalId: number, status: ProposalStatus | string, event?: Event): void {
    event?.stopPropagation();
    const existing = this.proposals().find(p => p.id === proposalId);
    if (existing && this.isProposalDecisionLocked(existing)) {
      this.triggerToast('Décision déjà verrouillée pour cette proposition', 'info');
      return;
    }

    const typedStatus = status as ProposalStatus;
    this.chefService.updateProposalStatus(proposalId, typedStatus).subscribe({
      next: (updated) => {
        const nextStatus = (updated.status as ProposalStatus) || typedStatus;
        this.proposals.update(list =>
          list.map(p => (p.id === proposalId ? { ...p, status: nextStatus } : p))
        );
        if (this.selectedProposal()?.id === proposalId) {
          this.selectedProposal.set({ ...this.selectedProposal()!, status: nextStatus });
        }
        this.triggerToast(`Proposition : ${getProposalStatusFrenchLabel(nextStatus)} (verrouillée)`, 'success');
      },
      error: () => this.triggerToast('Erreur lors de la mise à jour de la proposition', 'info')
    });
  }

  moveProposalToQueue(proposalId: number, routingQueue: ProposalRoutingQueue, event?: Event): void {
    event?.stopPropagation();
    this.chefService.updateProposalRouting(proposalId, routingQueue).subscribe({
      next: () => {
        this.loadData();
        this.triggerToast(`Proposition déplacée vers ${routingQueue}`, 'success');
      },
      error: () => this.triggerToast('Erreur lors du routage de la proposition', 'info')
    });
  }

  deleteProposal(proposalId: number, event?: Event): void {
    event?.stopPropagation();
    this.chefService.deleteProposal(proposalId).subscribe({
      next: () => {
        this.proposals.update(list => list.filter(p => p.id !== proposalId));
        if (this.selectedProposal()?.id === proposalId) {
          this.closeDetails();
        }
        this.triggerToast('Proposition supprimée définitivement', 'info');
      },
      error: () => this.triggerToast('Erreur lors de la suppression de la proposition', 'info')
    });
  }

  formatHolidayLabel(holidayId?: string | null): string {
    switch (holidayId) {
      case 'fete-du-trone':
        return 'Fête du Trône';
      case 'marche-verte':
        return 'Marche Verte';
      case 'fete-independance':
        return "Fête de l'Indépendance";
      case 'fete-jeunesse':
        return 'Fête de la Jeunesse';
      default:
        return holidayId || 'Auto-détection';
    }
  }

  getComplianceLabel(status?: string | null): string {
    switch ((status || '').toUpperCase().trim()) {
      case 'CONFORME':
        return 'Conforme';
      case 'PARTIEL':
        return 'Partiel';
      case 'NON_CONFORME':
        return 'Non conforme';
      case 'SPAM':
        return 'Spam';
      case 'FALLBACK':
        return 'Mode repli';
      default:
        return status || '';
    }
  }

  getComplianceBadgeClass(status?: string | null): string {
    switch ((status || '').toUpperCase().trim()) {
      case 'CONFORME':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'PARTIEL':
        return 'bg-amber-50 text-amber-800 border-amber-200';
      case 'NON_CONFORME':
      case 'SPAM':
        return 'bg-red-50 text-red-700 border-red-200';
      default:
        return 'bg-slate-100 text-slate-600 border-slate-200';
    }
  }

  getAiStatusBadgeClass(aiStatus?: string | null): string {
    switch ((aiStatus || '').toUpperCase().trim()) {
      case 'VALIDATED':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'DOUBLON':
        return 'bg-amber-50 text-amber-800 border-amber-200';
      case 'A_VERIFIER':
        return 'bg-orange-50 text-orange-800 border-orange-200';
      case 'SPAM':
        return 'bg-red-50 text-red-700 border-red-200';
      default:
        return 'bg-slate-100 text-slate-600 border-slate-200';
    }
  }

  getAiStatusLabel(aiStatus?: string | null): string {
    switch ((aiStatus || '').toUpperCase().trim()) {
      case 'VALIDATED':
        return 'Validé IA';
      case 'DOUBLON':
        return 'Doublon IA';
      case 'A_VERIFIER':
        return 'À vérifier';
      case 'SPAM':
        return 'Hors-sujet / Spam';
      default:
        return aiStatus || 'Non analysé';
    }
  }

  onPhotoError(event: Event): void {
    const img = event.target as HTMLImageElement | null;
    if (img && img.src !== this.fallbackPhoto) {
      img.src = this.fallbackPhoto;
    }
  }

  getStatusBadgeClass(status?: string): string {
    switch ((status || '').toUpperCase().trim()) {
      case 'RESOLU':
      case 'APPROUVEE':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'EN_COURS':
      case 'PLANIFIEE':
        return 'bg-sky-50 text-sky-700 border-sky-200';
      case 'ANNULEE':
      case 'REJETEE':
        return 'bg-rose-50 text-rose-700 border-rose-200';
      default:
        return 'bg-amber-50 text-amber-800 border-amber-200';
    }
  }

  getUserInitials(): string {
    const p = this.currentUser().prenom?.[0] || 'C';
    const n = this.currentUser().nom?.[0] || 'S';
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
      if (this.toast()?.message === message) {
        this.toast.set(null);
      }
    }, 3200);
  }
}