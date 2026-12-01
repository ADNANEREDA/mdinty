export type AdminRole =
  | 'CITOYEN'
  | 'CHEF_SERVICE'
  | 'MEMBRE_EQUIPE'
  | 'EQUIPE_TERRAIN'
  | 'ADMIN';

export interface AdminKpis {
  totalCitizens: number;
  totalStaff: number;
  disabledUsers: number;
  totalIncidents: number;
  openIncidents: number;
  resolvedIncidents: number;
  totalProposals: number;
  approvedProposals: number;
  totalFieldCostMad: number;
  committedProposalBudgetMad: number;
}

export interface AdminOverview {
  kpis: AdminKpis;
  incidentsByCategory: Record<string, number>;
  fieldCostByCategory: Record<string, number>;
  slaAlerts?: unknown[];
}

export interface AdminUser {
  id: number;
  nom: string;
  prenom: string;
  email: string;
  telephone?: string;
  role: AdminRole | string;
  serviceName?: string | null;
  enabled: boolean;
  createdAt?: string;
}

export interface CreateAdminUserPayload {
  nom: string;
  prenom: string;
  email: string;
  telephone?: string;
  password?: string;
  role: AdminRole;
  serviceName?: string | null;
}

export interface UpdateUserRolePayload {
  role: AdminRole;
  serviceName?: string | null;
}

export interface AdminProposal {
  id: number;
  title: string;
  description: string;
  theme?: string;
  address?: string;
  status?: string;
  authorName?: string;
  estimatedCostMad?: number | null;
  createdAt?: string;
}

export interface BlogPost {
  id?: number;
  title: string;
  subtitle?: string;
  summary: string;
  content: string;
  category: string;
  district?: string | null;
  imageUrl: string;
  authorName?: string;
  readingTimeMinutes?: number;
  tags?: string;
  featured?: boolean;
  status: 'BROUILLON' | 'PUBLIE' | string;
  publishedAt?: string | null;
  createdAt?: string;
}

export interface RagRuleReadOnly {
  documentId: string;
  title: string;
  category: string;
  maxBudgetMad?: number;
  readOnlySource?: string;
}

export interface AuditLogEntry {
  id: number;
  action: string;
  targetType: string;
  targetId?: string | null;
  details: string;
  actorEmail: string;
  createdAt: string;
}

export interface AdminSystemStatus {
  backendStatus: string;
  aiServiceUrl: string;
  aiServiceReachable: boolean;
  aiHealth: unknown;
  ragRulesReadOnly: RagRuleReadOnly[] | unknown;
  auditLogs: AuditLogEntry[];
}