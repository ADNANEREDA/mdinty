import { Routes } from '@angular/router';
import { Login } from './auth/login/login';
import { Register } from './auth/register/register';
import { Dashboard } from './citizen/dashboard/dashboard';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./pages/home/home.component').then((m) => m.HomeComponent),
    pathMatch: 'full',
  },
  {
    path: 'a-propos',
    loadComponent: () =>
      import('./pages/about/about.component').then((m) => m.AboutComponent),
  },
  {
    path: 'blog',
    loadComponent: () =>
      import('./pages/blog/blog.component').then((m) => m.BlogComponent),
  },
  {
    path: 'carte-fes',
    loadComponent: () =>
      import('./pages/carte-fes/carte-fes.component').then((m) => m.CarteFesComponent),
  },
  { path: 'login', component: Login },
  { path: 'register', component: Register },
  { path: 'citizen/dashboard', component: Dashboard },
  {
    path: 'chef/dashboard',
    loadComponent: () => import('./chef/dashboard/dashboard').then((m) => m.Dashboard),
  },
  {
    path: 'field-team/dashboard',
    loadComponent: () =>
      import('./equipe-terrain/dashboard/dashboard').then((m) => m.FieldTeamDashboard),
  },
  {
    path: 'admin/dashboard',
    loadComponent: () =>
      import('./admin/dashboard').then((m) => m.AdminDashboardComponent),
  },
];