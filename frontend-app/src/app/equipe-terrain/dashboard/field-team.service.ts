import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { ServiceIncident, TeamKey, TeamMember } from '../../chef/dashboard/chef.model';

export interface MaterialUsedPayload {
  name: string;
  quantity: number;
  unitCostMad: number;
}

export interface ResolveMissionMetadata {
  actualCostMad?: number;
  agentsCount?: number;
  interventionSummary?: string;
  materialsUsed?: MaterialUsedPayload[];
}

@Injectable({
  providedIn: 'root'
})
export class FieldTeamService {
  private http = inject(HttpClient);
  private readonly apiUrl = 'http://localhost:8080/api/field-team';

  private getAuthHeaders(): HttpHeaders {
    const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
    return new HttpHeaders({
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    });
  }

  getMissions(teamKey: TeamKey): Observable<ServiceIncident[]> {
    return this.http.get<ServiceIncident[]>(`${this.apiUrl}/${teamKey}/missions`, {
      headers: this.getAuthHeaders()
    });
  }

  getMembers(teamKey: TeamKey): Observable<TeamMember[]> {
    return this.http.get<TeamMember[]>(`${this.apiUrl}/${teamKey}/members`, {
      headers: this.getAuthHeaders()
    });
  }

  addMember(
    teamKey: TeamKey,
    payload: { fullName: string; roleTitle: string; phone?: string }
  ): Observable<TeamMember> {
    return this.http.post<TeamMember>(`${this.apiUrl}/${teamKey}/members`, payload, {
      headers: this.getAuthHeaders()
    });
  }

  resolveMission(
    incidentId: number,
    resolutionNote: string,
    photo: File,
    participatingMembers?: string,
    metadata?: ResolveMissionMetadata
  ): Observable<ServiceIncident> {
    const formData = new FormData();
    formData.append('resolutionNote', resolutionNote);
    formData.append('photo', photo);

    if (participatingMembers) {
      formData.append('participatingMembers', participatingMembers);
    }
    if (metadata?.interventionSummary != null) {
      formData.append('interventionSummary', metadata.interventionSummary);
    }
    if (metadata?.actualCostMad != null) {
      formData.append('actualCostMad', String(metadata.actualCostMad));
    }
    if (metadata?.agentsCount != null) {
      formData.append('agentsCount', String(metadata.agentsCount));
    }
    if (metadata?.materialsUsed != null) {
      formData.append('materialsUsed', JSON.stringify(metadata.materialsUsed));
    }

    return this.http.post<ServiceIncident>(
      `${this.apiUrl}/incidents/${incidentId}/resolve`,
      formData,
      { headers: this.getAuthHeaders() }
    );
  }
}