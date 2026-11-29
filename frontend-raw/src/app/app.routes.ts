import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { ShellComponent } from './layout/shell.component';

export const routes: Routes = [
  { path: 'auth/login', loadComponent: () => import('./features/auth/login.component').then(m => m.LoginComponent) },
  {
    path: '',
    component: ShellComponent,
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: 'dashboard', loadComponent: () => import('./features/dashboard/dashboard.component').then(m => m.DashboardComponent) },
      { path: 'crm', loadComponent: () => import('./features/crm/crm.component').then(m => m.CrmComponent) },
      { path: 'students', loadComponent: () => import('./features/students/students.component').then(m => m.StudentsComponent) },
      { path: 'academics', loadComponent: () => import('./features/academics/academics.component').then(m => m.AcademicsComponent) },
      { path: 'exams', loadComponent: () => import('./features/exams/exams.component').then(m => m.ExamsComponent) },
      { path: 'finance', loadComponent: () => import('./features/finance/finance.component').then(m => m.FinanceComponent) },
      { path: 'library', loadComponent: () => import('./features/library/library.component').then(m => m.LibraryComponent) },
      { path: 'hostel', loadComponent: () => import('./features/hostel/hostel.component').then(m => m.HostelComponent) },
      { path: 'inventory', loadComponent: () => import('./features/inventory/inventory.component').then(m => m.InventoryComponent) },
      { path: 'front-office', loadComponent: () => import('./features/front-office/front-office.component').then(m => m.FrontOfficeComponent) },
      { path: 'doc-hub', loadComponent: () => import('./features/doc-hub/doc-hub.component').then(m => m.DocHubComponent) },
      { path: 'hr', loadComponent: () => import('./features/hr/hr.component').then(m => m.HrComponent) },
      { path: 'cms', loadComponent: () => import('./features/cms/cms.component').then(m => m.CmsComponent) },
      { path: 'comms', loadComponent: () => import('./features/comms/comms.component').then(m => m.CommsComponent) },
      { path: 'transport', loadComponent: () => import('./features/transport/transport.component').then(m => m.TransportComponent) },
      { path: 'ai', loadComponent: () => import('./features/ai-copilot/ai-copilot.component').then(m => m.AiCopilotComponent) },
      { path: 'admin', loadComponent: () => import('./features/admin-settings/admin-settings.component').then(m => m.AdminSettingsComponent) }
    ]
  },
  { path: '**', redirectTo: 'dashboard' }
];
