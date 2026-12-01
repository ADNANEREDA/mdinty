import { Inject, Injectable, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import {
  AdminOverview,
  AdminProposal,
  AdminSystemStatus,
  AdminUser,
  BlogPost,
  CreateAdminUserPayload,
  UpdateUserRolePayload
} from './admin.model';

@Injectable({
  providedIn: 'root'
})
export class AdminService {
  private readonly baseUrl = 'http://localhost:8080/api';
  private readonly adminUrl = `${this.baseUrl}/admin`;
  private readonly isBrowser: boolean;

  constructor(
    private readonly http: HttpClient,
    @Inject(PLATFORM_ID) platformId: object
  ) {
    this.isBrowser = isPlatformBrowser(platformId);
  }

  private getAuthHeaders(): HttpHeaders {
    let token: string | null = null;

    if (this.isBrowser) {
      token =
        localStorage.getItem('token') ||
        localStorage.getItem('access_token') ||
        localStorage.getItem('jwt');
    }

    if (token) {
      return new HttpHeaders({
        Authorization: `Bearer ${token}`
      });
    }
    return new HttpHeaders();
  }

  getOverview(slaHours = 48): Observable<AdminOverview> {
    const params = new HttpParams().set('slaHours', String(slaHours));
    return this.http.get<AdminOverview>(`${this.adminUrl}/overview`, {
      headers: this.getAuthHeaders(),
      params
    });
  }

  getUsers(): Observable<AdminUser[]> {
    return this.http.get<AdminUser[]>(`${this.adminUrl}/users`, {
      headers: this.getAuthHeaders()
    });
  }

  createUser(payload: CreateAdminUserPayload): Observable<AdminUser> {
    return this.http.post<AdminUser>(`${this.adminUrl}/users`, payload, {
      headers: this.getAuthHeaders()
    });
  }

  updateUserRole(userId: number, payload: UpdateUserRolePayload): Observable<AdminUser> {
    return this.http.put<AdminUser>(`${this.adminUrl}/users/${userId}/role`, payload, {
      headers: this.getAuthHeaders()
    });
  }

  toggleUserEnabled(userId: number): Observable<AdminUser> {
    return this.http.patch<AdminUser>(`${this.adminUrl}/users/${userId}/toggle-enabled`, {}, {
      headers: this.getAuthHeaders()
    });
  }

  getProposals(): Observable<AdminProposal[]> {
    return this.http.get<AdminProposal[]>(`${this.adminUrl}/proposals`, {
      headers: this.getAuthHeaders()
    });
  }

  updateProposal(proposalId: number, payload: Partial<AdminProposal>): Observable<AdminProposal> {
    return this.http.put<AdminProposal>(`${this.adminUrl}/proposals/${proposalId}`, payload, {
      headers: this.getAuthHeaders()
    });
  }

  publishProposalToBlog(proposalId: number): Observable<BlogPost> {
    return this.http.post<BlogPost>(
      `${this.adminUrl}/proposals/${proposalId}/publish-blog`,
      {},
      { headers: this.getAuthHeaders() }
    );
  }

  getAllBlogPosts(): Observable<BlogPost[]> {
    return this.http.get<BlogPost[]>(`${this.adminUrl}/blog`, {
      headers: this.getAuthHeaders()
    });
  }

  getPublicBlogPosts(): Observable<BlogPost[]> {
    return this.http.get<BlogPost[]>(`${this.baseUrl}/blog`);
  }

  createBlogPost(post: BlogPost): Observable<BlogPost> {
    return this.http.post<BlogPost>(`${this.adminUrl}/blog`, post, {
      headers: this.getAuthHeaders()
    });
  }

  updateBlogPost(id: number, post: Partial<BlogPost>): Observable<BlogPost> {
    return this.http.put<BlogPost>(`${this.adminUrl}/blog/${id}`, post, {
      headers: this.getAuthHeaders()
    });
  }

  deleteBlogPost(id: number): Observable<void> {
    return this.http.delete<void>(`${this.adminUrl}/blog/${id}`, {
      headers: this.getAuthHeaders()
    });
  }

  getSystemStatus(): Observable<AdminSystemStatus> {
    return this.http.get<AdminSystemStatus>(`${this.adminUrl}/system`, {
      headers: this.getAuthHeaders()
    });
  }
}