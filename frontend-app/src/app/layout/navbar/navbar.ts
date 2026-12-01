import { Component, OnInit, PLATFORM_ID, inject } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';

@Component({
  selector: 'app-navbar',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterLinkActive],
  templateUrl: './navbar.html',
})
export class NavbarComponent implements OnInit {
  private platformId = inject(PLATFORM_ID);

  mobileMenuOpen = false;
  isLoggedIn = false;
  userName = '';
  dashboardRoute = '/login';

  constructor(private router: Router) {}

  ngOnInit(): void {
    this.refreshSessionState();
  }

  refreshSessionState(): void {
    if (!isPlatformBrowser(this.platformId)) {
      this.isLoggedIn = false;
      this.userName = '';
      this.dashboardRoute = '/login';
      return;
    }

    const token = localStorage.getItem('token') || localStorage.getItem('access_token');
    const rawUser = localStorage.getItem('user') || localStorage.getItem('currentUser');

    this.isLoggedIn = Boolean(token);

    if (rawUser) {
      try {
        const parsed = JSON.parse(rawUser);
        const fullName = [parsed?.prenom, parsed?.nom].filter(Boolean).join(' ').trim();
        this.userName = fullName || parsed?.name || parsed?.email || 'Mon compte';
        this.dashboardRoute = this.resolveDashboardRoute(parsed?.role || parsed?.roles);
      } catch {
        this.userName = 'Mon compte';
        this.dashboardRoute = '/login';
      }
    } else if (this.isLoggedIn) {
      this.userName = 'Mon compte';
      this.dashboardRoute = '/login';
    } else {
      this.userName = '';
      this.dashboardRoute = '/login';
    }
  }

  private resolveDashboardRoute(roleOrRoles: unknown): string {
    const roleStr = Array.isArray(roleOrRoles)
      ? roleOrRoles.join(',').toUpperCase()
      : String(roleOrRoles || '').toUpperCase();

    if (roleStr.includes('ADMIN')) return '/admin/dashboard';
    if (roleStr.includes('CHEF')) return '/chef/dashboard';
    if (roleStr.includes('EQUIPE') || roleStr.includes('TERRAIN')) return '/field-team/dashboard';
    if (roleStr.includes('CITOYEN') || roleStr.includes('USER')) return '/citizen/dashboard';
    return '/login';
  }

  toggleMenu(): void {
    this.mobileMenuOpen = !this.mobileMenuOpen;
  }

  closeMenu(): void {
    this.mobileMenuOpen = false;
  }

  goToDashboard(): void {
    this.closeMenu();
    this.refreshSessionState();
    this.router.navigate([this.dashboardRoute]);
  }
}