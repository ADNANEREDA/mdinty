import {
  ChangeDetectorRef,
  Component,
  Inject,
  OnDestroy,
  OnInit,
  PLATFORM_ID
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError, finalize } from 'rxjs/operators';
import { AdminService } from './admin.service';
import {
  AdminOverview,
  AdminProposal,
  AdminRole,
  AdminSystemStatus,
  AdminUser,
  AuditLogEntry,
  BlogPost,
  CreateAdminUserPayload,
  RagRuleReadOnly
} from './admin.model';

export type AdminTab = 'overview' | 'users' | 'proposals' | 'blog' | 'ai' | 'audit';

interface CategoryChartItem {
  code: string;
  label: string;
  count: number;
  costMad: number;
  avgCostMad: number;
  pct: number;
  color: string;
}

@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './dashboard.html'
})
export class AdminDashboardComponent implements OnInit, OnDestroy {
  activeTab: AdminTab = 'overview';

  adminName = 'Hassan Alami';
  adminEmail = 'admin@fes.ma';

  loading = false;
  autoRefresh = true;
  lastUpdatedAt: Date | null = null;
  toastMessage = '';
  toastType: 'success' | 'error' = 'success';

  private refreshTimer: ReturnType<typeof setInterval> | null = null;
  private readonly isBrowser: boolean;

  private readonly categoryLabelsFr: Record<string, string> = {
    ROAD_DAMAGE: 'Voirie & Chaussée',
    STREETLIGHT: 'Éclairage public',
    WASTE: 'Propreté & Déchets',
    WATER_LEAK: 'Eau & Canalisations',
    INFRASTRUCTURE: 'Infrastructure urbaine',
    PUBLIC_SPACE: 'Espaces publics',
    MOBILITY: 'Mobilité & Transport'
  };

  overview: AdminOverview | null = null;

  users: AdminUser[] = [];
  userSearch = '';
  roleFilter = 'ALL';
  readonly roles: AdminRole[] = [
    'CITOYEN',
    'CHEF_SERVICE',
    'MEMBRE_EQUIPE',
    'EQUIPE_TERRAIN',
    'ADMIN'
  ];
  newUser: CreateAdminUserPayload = {
    nom: '',
    prenom: '',
    email: '',
    telephone: '',
    password: '',
    role: 'MEMBRE_EQUIPE',
    serviceName: ''
  };
  roleEdits: Record<number, { role: AdminRole; serviceName: string }> = {};

  proposals: AdminProposal[] = [];
  proposalFilter = 'ALL';
  proposalSearch = '';
  republishedProposalIds = new Set<number>();

  blogPosts: BlogPost[] = [];
  editingBlogId: number | null = null;
  blogForm: BlogPost = this.createEmptyBlogForm();

  systemStatus: AdminSystemStatus | null = null;
  auditSearch = '';
  auditActionFilter = 'ALL';

  private readonly palette = ['#0f4c81', '#d97706', '#0d9488', '#4f46e5', '#dc2626', '#64748b'];

  constructor(
    private readonly adminService: AdminService,
    private readonly router: Router,
    private readonly cdr: ChangeDetectorRef,
    @Inject(PLATFORM_ID) platformId: object
  ) {
    this.isBrowser = isPlatformBrowser(platformId);
  }

  ngOnInit(): void {
    if (!this.isBrowser) return;
    this.hydrateAdminIdentity();
    this.syncAllData(false);
    this.startAutoRefresh();
  }

  ngOnDestroy(): void {
    this.stopAutoRefresh();
  }

  formatCategoryFr(code: string): string {
    if (!code) return 'Autre';
    const upper = code.trim().toUpperCase();
    if (this.categoryLabelsFr[upper]) {
      return this.categoryLabelsFr[upper];
    }
    return upper
      .replace(/_/g, ' ')
      .toLowerCase()
      .replace(/\b\w/g, (c) => c.toUpperCase());
  }

  private hydrateAdminIdentity(): void {
    if (!this.isBrowser) return;
    try {
      const rawUser = localStorage.getItem('currentUser');
      if (rawUser) {
        const parsed = JSON.parse(rawUser);
        const fullName = [parsed?.prenom, parsed?.nom].filter(Boolean).join(' ').trim();
        if (fullName) {
          this.adminName = fullName;
        }
        if (parsed?.email) {
          this.adminEmail = parsed.email;
        }
        return;
      }

      const token = localStorage.getItem('token');
      if (token && token.split('.').length === 3) {
        const payload = JSON.parse(atob(token.split('.')[1]));
        if (payload?.sub) {
          this.adminEmail = payload.sub;
          this.adminName = payload.sub.split('@')[0];
        }
      }
    } catch {
      // Garde l'identité courante
    }
  }

  logout(): void {
    if (this.isBrowser) {
      localStorage.removeItem('token');
      localStorage.removeItem('access_token');
      localStorage.removeItem('jwt');
      localStorage.removeItem('currentUser');
    }
    this.router.navigate(['/login']);
  }

  private createEmptyBlogForm(): BlogPost {
    return {
      title: '',
      subtitle: '',
      summary: '',
      content: '',
      category: 'ACTUALITE_FES',
      district: '',
      imageUrl: '',
      authorName: this.adminName,
      readingTimeMinutes: 3,
      tags: 'Fès, Smart City, Mdinty',
      featured: false,
      status: 'PUBLIE'
    };
  }

  toggleAutoRefresh(): void {
    this.autoRefresh = !this.autoRefresh;
    if (this.autoRefresh) {
      this.startAutoRefresh();
      this.notify('Actualisation automatique activée (30s).');
    } else {
      this.stopAutoRefresh();
      this.notify('Actualisation automatique en pause.');
    }
    this.cdr.detectChanges();
  }

  private startAutoRefresh(): void {
    this.stopAutoRefresh();
    if (!this.isBrowser || !this.autoRefresh) return;
    this.refreshTimer = setInterval(() => {
      this.syncAllData(false);
    }, 30000);
  }

  private stopAutoRefresh(): void {
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer);
      this.refreshTimer = null;
    }
  }

  selectTab(tab: AdminTab): void {
    this.activeTab = tab;
    this.syncAllData(false);
    this.cdr.detectChanges();
  }

  syncAllData(showSpinner = true): void {
    if (!this.isBrowser) return;
    if (showSpinner) {
      this.loading = true;
    }

    forkJoin({
      overview: this.adminService.getOverview(48).pipe(
        catchError((err) => {
          this.notify(err?.error?.message || 'Erreur chargement des statistiques.', 'error');
          return of(null);
        })
      ),
      users: this.adminService.getUsers().pipe(catchError(() => of([] as AdminUser[]))),
      proposals: this.adminService.getProposals().pipe(catchError(() => of([] as AdminProposal[]))),
      blogPosts: this.adminService.getAllBlogPosts().pipe(catchError(() => of([] as BlogPost[]))),
      systemStatus: this.adminService.getSystemStatus().pipe(catchError(() => of(null)))
    })
      .pipe(
        finalize(() => {
          this.loading = false;
          this.cdr.detectChanges();
        })
      )
      .subscribe(({ overview, users, proposals, blogPosts, systemStatus }) => {
        if (overview) {
          this.overview = overview;
        }

        this.users = users;
        this.roleEdits = {};
        for (const u of users) {
          this.roleEdits[u.id] = {
            role: (u.role as AdminRole) || 'CITOYEN',
            serviceName: u.serviceName || ''
          };
        }

        this.proposals = proposals;
        this.blogPosts = blogPosts;
        if (systemStatus) {
          this.systemStatus = systemStatus;
        }
        this.lastUpdatedAt = new Date();
        this.cdr.detectChanges();
      });
  }

  private notify(msg: string, type: 'success' | 'error' = 'success'): void {
    this.toastMessage = msg;
    this.toastType = type;
    this.cdr.detectChanges();
    setTimeout(() => {
      if (this.toastMessage === msg) {
        this.toastMessage = '';
        this.cdr.detectChanges();
      }
    }, 4500);
  }

  // --- Indices décisionnels pertinents pour l'administrateur ---
  get resolutionRate(): number {
    const k = this.overview?.kpis;
    if (!k || !k.totalIncidents) return 0;
    return Math.round((k.resolvedIncidents / k.totalIncidents) * 100);
  }

  get openIncidentsSharePct(): number {
    const k = this.overview?.kpis;
    if (!k || !k.totalIncidents) return 0;
    return Math.round((k.openIncidents / k.totalIncidents) * 100);
  }

  get proposalValidationRate(): number {
    const total = this.proposals.length;
    if (!total) return 0;
    const validated = this.proposals.filter((p) => {
      const st = (p.status || '').toUpperCase();
      return st === 'APPROUVEE' || st === 'PLANIFIEE' || st === 'VALIDE' || st === 'VALIDEE';
    }).length;
    return Math.round((validated / total) * 100);
  }

  get avgIncidentCostMad(): number {
    const k = this.overview?.kpis;
    if (!k || !k.totalIncidents) return 0;
    return Math.round((k.totalFieldCostMad || 0) / k.totalIncidents);
  }

  get avgProposalBudgetMad(): number {
    const k = this.overview?.kpis;
    if (!k || !k.totalProposals) return 0;
    return Math.round(
      (k.committedProposalBudgetMad || 0) / Math.max(1, k.approvedProposals || k.totalProposals)
    );
  }

  get activeUsersRate(): number {
    const total = this.users.length;
    if (!total) return 100;
    const active = this.users.filter((u) => u.enabled).length;
    return Math.round((active / total) * 100);
  }

  get publishedArticlesCount(): number {
    return this.blogPosts.filter((b) => (b.status || '').toUpperCase() === 'PUBLIE').length;
  }

  get totalBudgetPoolMad(): number {
    const k = this.overview?.kpis;
    if (!k) return 0;
    return (k.totalFieldCostMad || 0) + (k.committedProposalBudgetMad || 0);
  }

  get fieldCostSharePct(): number {
    const total = this.totalBudgetPoolMad;
    if (!total) return 50;
    return Math.round(((this.overview?.kpis.totalFieldCostMad || 0) / total) * 100);
  }

  get categoryChartItems(): CategoryChartItem[] {
    const counts = this.overview?.incidentsByCategory || {};
    const costs = this.overview?.fieldCostByCategory || {};
    const keys = Array.from(new Set([...Object.keys(counts), ...Object.keys(costs)]));
    const maxCount = Math.max(1, ...keys.map((k) => counts[k] || 0));

    return keys
      .map((code, idx) => {
        const count = counts[code] || 0;
        const costMad = costs[code] || 0;
        return {
          code,
          label: this.formatCategoryFr(code),
          count,
          costMad,
          avgCostMad: count > 0 ? Math.round(costMad / count) : 0,
          pct: Math.max(6, Math.round((count / maxCount) * 100)),
          color: this.palette[idx % this.palette.length]
        };
      })
      .sort((a, b) => b.count - a.count);
  }

  get topCostCategories(): CategoryChartItem[] {
    return [...this.categoryChartItems].sort((a, b) => b.costMad - a.costMad);
  }

  get proposalStatusBreakdown(): Array<{ status: string; count: number }> {
    const map = new Map<string, number>();
    for (const p of this.proposals) {
      const st = (p.status || 'SOUMISE').toUpperCase();
      map.set(st, (map.get(st) || 0) + 1);
    }
    return Array.from(map.entries()).map(([status, count]) => ({ status, count }));
  }

  // --- Utilisateurs & Rôles ---
  get filteredUsers(): AdminUser[] {
    const q = this.userSearch.trim().toLowerCase();
    return this.users.filter((u) => {
      const matchesRole = this.roleFilter === 'ALL' || u.role === this.roleFilter;
      if (!matchesRole) return false;
      if (!q) return true;
      return (
        (u.nom || '').toLowerCase().includes(q) ||
        (u.prenom || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.role || '').toLowerCase().includes(q) ||
        (u.serviceName || '').toLowerCase().includes(q)
      );
    });
  }

  createUser(): void {
    if (!this.newUser.email.trim()) {
      this.notify('Veuillez saisir un email.', 'error');
      return;
    }

    this.adminService.createUser(this.newUser).subscribe({
      next: (created) => {
        this.notify(`Compte créé : ${created.email}`);
        this.newUser = {
          nom: '',
          prenom: '',
          email: '',
          telephone: '',
          password: '',
          role: 'MEMBRE_EQUIPE',
          serviceName: ''
        };
        this.syncAllData(false);
      },
      error: (err) => {
        this.notify(err?.error?.message || 'Erreur lors de la création.', 'error');
      }
    });
  }

  saveUserRole(userId: number): void {
    const edit = this.roleEdits[userId];
    if (!edit) return;

    this.adminService
      .updateUserRole(userId, {
        role: edit.role,
        serviceName: edit.serviceName.trim() || null
      })
      .subscribe({
        next: () => {
          this.notify(`Rôle & service enregistrés pour #${userId}.`);
          this.syncAllData(false);
        },
        error: (err) => {
          this.notify(err?.error?.message || 'Erreur lors de la mise à jour.', 'error');
        }
      });
  }

  toggleUserEnabled(user: AdminUser): void {
    this.adminService.toggleUserEnabled(user.id).subscribe({
      next: (updated) => {
        this.notify(`Compte ${updated.email} ${updated.enabled ? 'activé' : 'désactivé'}.`);
        this.syncAllData(false);
      },
      error: (err) => {
        this.notify(err?.error?.message || 'Erreur changement statut.', 'error');
      }
    });
  }

  // --- Propositions & Republier ---
  get filteredProposals(): AdminProposal[] {
    const q = this.proposalSearch.trim().toLowerCase();
    return this.proposals.filter((p) => {
      const st = (p.status || '').toUpperCase();
      const matchesStatus = this.proposalFilter === 'ALL' || st === this.proposalFilter;
      if (!matchesStatus) return false;
      if (!q) return true;
      return (
        (p.title || '').toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q) ||
        (p.authorName || '').toLowerCase().includes(q) ||
        (p.address || '').toLowerCase().includes(q)
      );
    });
  }

  republishProposal(proposal: AdminProposal): void {
    this.adminService.publishProposalToBlog(proposal.id).subscribe({
      next: (post) => {
        this.republishedProposalIds.add(proposal.id);
        this.notify(`Proposition republiée sur le blog : "${post.title}"`);
        this.syncAllData(false);
      },
      error: (err) => {
        this.notify(err?.error?.message || 'Erreur lors de la republication.', 'error');
      }
    });
  }

  // --- Blog Pro avec Image Obligatoire ---
  onBlogImageFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      this.notify('Veuillez sélectionner un fichier image valide.', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const rawDataUrl = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        const maxWidth = 640;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          this.blogForm.imageUrl = canvas.toDataURL('image/jpeg', 0.72);
        } else {
          this.blogForm.imageUrl = rawDataUrl;
        }
        this.cdr.detectChanges();
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  }

  resetBlogForm(): void {
    this.editingBlogId = null;
    this.blogForm = this.createEmptyBlogForm();
  }

  editBlogPost(post: BlogPost): void {
    this.editingBlogId = post.id ?? null;
    this.blogForm = {
      title: post.title,
      subtitle: post.subtitle || '',
      summary: post.summary,
      content: post.content,
      category: post.category,
      district: post.district || '',
      imageUrl: post.imageUrl || '',
      authorName: post.authorName || this.adminName,
      readingTimeMinutes: post.readingTimeMinutes || 3,
      tags: post.tags || '',
      featured: Boolean(post.featured),
      status: post.status
    };
  }

  saveBlogPost(): void {
    if (!this.blogForm.title.trim() || !this.blogForm.content.trim()) {
      this.notify('Le titre et le contenu sont obligatoires.', 'error');
      return;
    }

    if (!this.blogForm.imageUrl || !this.blogForm.imageUrl.trim()) {
      this.notify("L'image de l'article est obligatoire (URL ou fichier image).", 'error');
      return;
    }

    const cleanPayload: BlogPost = {
      title: this.blogForm.title.trim(),
      summary:
        (this.blogForm.summary || '').trim() ||
        (this.blogForm.subtitle || '').trim() ||
        this.blogForm.content.trim().slice(0, 140),
      content: this.buildRichArticleContent(this.blogForm),
      category: (this.blogForm.category || 'ACTUALITE_FES').trim(),
      district: (this.blogForm.district || '').trim() || null,
      imageUrl: this.blogForm.imageUrl.trim(),
      authorName: (this.blogForm.authorName || '').trim() || this.adminName,
      status: (this.blogForm.status || 'PUBLIE').trim()
    };

    const req$ =
      this.editingBlogId !== null
        ? this.adminService.updateBlogPost(this.editingBlogId, cleanPayload)
        : this.adminService.createBlogPost(cleanPayload);

    req$.subscribe({
      next: () => {
        this.notify(this.editingBlogId !== null ? 'Article mis à jour.' : 'Article publié avec image.');
        this.resetBlogForm();
        this.syncAllData(false);
      },
      error: (err) => {
        const backendMsg =
          err?.error?.message ||
          err?.error?.error ||
          (typeof err?.error === 'string' ? err.error : '') ||
          `Erreur ${err?.status || ''} lors de l'enregistrement de l'article.`;
        this.notify(backendMsg, 'error');
      }
    });
  }

  private buildRichArticleContent(form: BlogPost): string {
    const metaLines: string[] = [];
    if (form.subtitle?.trim()) {
      metaLines.push(`Sous-titre : ${form.subtitle.trim()}`);
    }
    if (form.readingTimeMinutes) {
      metaLines.push(`Lecture : ${form.readingTimeMinutes} min`);
    }
    if (form.tags?.trim()) {
      metaLines.push(`Tags : ${form.tags.trim()}`);
    }
    if (form.featured) {
      metaLines.push('À la une : Oui');
    }

    if (metaLines.length === 0) {
      return form.content.trim();
    }
    return `${form.content.trim()}\n\n---\n${metaLines.join(' · ')}`;
  }

  removeBlogPost(post: BlogPost): void {
    if (!post.id) return;
    this.adminService.deleteBlogPost(post.id).subscribe({
      next: () => {
        this.notify(`Article "${post.title}" supprimé.`);
        this.syncAllData(false);
      },
      error: (err) => {
        this.notify(err?.error?.message || 'Erreur lors de la suppression.', 'error');
      }
    });
  }

  // --- Système IA & Audit séparés ---
  getRagRulesList(): RagRuleReadOnly[] {
    const raw = this.systemStatus?.ragRulesReadOnly;
    return Array.isArray(raw) ? (raw as RagRuleReadOnly[]) : [];
  }

  get auditActionOptions(): string[] {
    const logs = this.systemStatus?.auditLogs || [];
    return Array.from(new Set(logs.map((l) => l.action).filter(Boolean)));
  }

  get filteredAuditLogs(): AuditLogEntry[] {
    const logs = this.systemStatus?.auditLogs || [];
    const q = this.auditSearch.trim().toLowerCase();
    return logs.filter((log) => {
      const matchesAction = this.auditActionFilter === 'ALL' || log.action === this.auditActionFilter;
      if (!matchesAction) return false;
      if (!q) return true;
      return (
        (log.actorEmail || '').toLowerCase().includes(q) ||
        (log.action || '').toLowerCase().includes(q) ||
        (log.targetType || '').toLowerCase().includes(q) ||
        (log.details || '').toLowerCase().includes(q)
      );
    });
  }
}