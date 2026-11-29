import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { ShellComponent } from './layout/shell.component';

export const routes: Routes = [
  {
    path: 'auth/login',
    loadComponent: () => import('./features/auth/login.component').then(m => m.LoginComponent)
  },
  {
    path: '',
    component: ShellComponent,
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: 'dashboard', loadComponent: () => import('./features/dashboard/dashboard.component').then(m => m.DashboardComponent) },
      { path: 'crm', loadComponent: () => import('./features/crm/crm.component').then(m => m.CrmComponent) },
      { path: 'students', loadComponent: () => import('./features/students/students.component').then(m => m.StudentsComponent) },
      { path: 'finance', loadComponent: () => import('./features/finance/finance.component').then(m => m.FinanceComponent) },
      { path: 'academics', loadComponent: () => import('./features/academics/academics.component').then(m => m.AcademicsComponent) },
      { path: 'hr', loadComponent: () => import('./features/hr/hr.component').then(m => m.HrComponent) },
      { path: 'comms', loadComponent: () => import('./features/comms/comms.component').then(m => m.CommsComponent) },
      { path: 'transport', loadComponent: () => import('./features/transport/transport.component').then(m => m.TransportComponent) },
      { path: 'ai', loadComponent: () => import('./features/ai-copilot/ai-copilot.component').then(m => m.AiCopilotComponent) },
      { path: 'admin', loadComponent: () => import('./features/admin-settings/admin-settings.component').then(m => m.AdminSettingsComponent) }
    ]
  },
  { path: '**', redirectTo: 'dashboard' }
];
