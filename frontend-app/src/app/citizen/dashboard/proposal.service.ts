import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { CitizenProposal, ProposalTheme } from './dashboard';

export interface CreateProposalPayload {
  title: string;
  theme: ProposalTheme;
  address: string;
  district?: string | null;
  latitude: number;
  longitude: number;
  description: string;
  authorName: string;
  userId?: number | string;
  targetHolidayId?: string | null;
  estimatedCostMad?: number | null;
  targetAudience?: string | null;
  estimatedParticipants?: number | null;
  logisticsNeeds?: string[];
}

export interface ProposalCriteriaScores {
  socialImpact: number;
  relevance: number;
  feasibility: number;
  budget: number;
  citizenSupport: number;
}

export interface SimilarProposalItem {
  id: number;
  title: string;
  similarityScore: number;
  distanceMeters?: number | null;
}

export interface ProposalEvidenceDoc {
  documentId: string;
  title: string;
  date?: string;
  excerpt: string;
  isVerified: boolean;
  similarity: number;
}

export interface RankedCitizenProposal extends CitizenProposal {
  rank?: number | null;
  routingQueue?: 'ELIGIBLE' | 'NEEDS_REVIEW' | 'SPAM' | string;
  eligibilityStatus?: 'CONFORME' | 'PARTIEL' | 'NON_CONFORME' | string;
  spamReason?: string | null;
  detectedLanguage?: string;
  matchedHolidayId?: string | null;
  matchedHolidayName?: string | null;
  extractedData?: Record<string, unknown>;
  scores?: ProposalCriteriaScores;
  ragScore?: number | null;
  manualScore?: number | null;
  humanOverride?: boolean;
  humanOverrideReason?: string | null;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  similarProposals?: SimilarProposalItem[];
  strengths?: string[];
  risks?: string[];
  missingInformation?: string[];
  evidence?: ProposalEvidenceDoc[];
  ragReason?: string;
  modelVersion?: string;
}

export interface OverrideProposalPayload {
  routingQueue?: 'ELIGIBLE' | 'NEEDS_REVIEW' | 'SPAM';
  manualScore?: number | null;
  reason: string;
  reviewedBy?: string;
}

@Injectable({ providedIn: 'root' })
export class ProposalService {
  private http = inject(HttpClient);
  private apiUrl = 'http://localhost:8080/api/proposals';

  getProposals(): Observable<CitizenProposal[]> {
    return this.http.get<CitizenProposal[]>(this.apiUrl);
  }

  getRankedProposals(): Observable<RankedCitizenProposal[]> {
    return this.http.get<RankedCitizenProposal[]>(`${this.apiUrl}/ranked`);
  }

  createProposal(payload: CreateProposalPayload): Observable<CitizenProposal> {
    return this.http.post<CitizenProposal>(this.apiUrl, payload);
  }

  toggleVote(id: number, userId?: number | string): Observable<CitizenProposal> {
    const url = userId !== undefined && userId !== null
      ? `${this.apiUrl}/${id}/vote?userId=${userId}`
      : `${this.apiUrl}/${id}/vote`;
    return this.http.put<CitizenProposal>(url, {});
  }

  updateProposalStatus(
    id: number,
    status: string,
    reviewedBy?: string,
    reason?: string
  ): Observable<CitizenProposal> {
    return this.http.put<CitizenProposal>(`${this.apiUrl}/${id}/status`, {
      status,
      reviewedBy,
      reason,
    });
  }

  overrideProposalDecision(id: number, payload: OverrideProposalPayload): Observable<CitizenProposal> {
    return this.http.put<CitizenProposal>(`${this.apiUrl}/${id}/override`, payload);
  }

  deleteProposal(id: number): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${id}`);
  }
}