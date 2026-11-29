import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../core/services/auth.service';
import { ApiService } from '../core/services/api.service';

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterOutlet, RouterLink, RouterLinkActive],
  styles: [`
    .topbar {
      position: fixed; top: 0; left: 0; right: 0; height: 62px; z-index: 50;
      background: rgba(255,255,255,0.94); backdrop-filter: blur(14px);
      border-bottom: 1px solid var(--tk-border); padding: 0 20px;
      display: flex; align-items: center; justify-content: space-between; gap: 14px;
    }
    .brand { display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 15px; }
    .brand img { height: 30px; }
    .pill {
      display: inline-flex; align-items: center; gap: 7px; padding: 4px 11px;
      border-radius: 999px; background: var(--tk-surface-low); border: 1px solid var(--tk-border);
      font-size: 11.5px; color: var(--tk-muted);
    }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--tk-emerald); }
    .sidebar {
      position: fixed; top: 62px; left: 0; bottom: 0; width: 252px; z-index: 40;
      background: #f8faff; border-right: 1px solid var(--tk-border);
      padding: 12px 10px; overflow-y: auto; display: flex; flex-direction: column; justify-content: space-between;
    }
    .nav-grp { margin-bottom: 14px; }
    .nav-lbl { padding: 0 10px 5px; font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; color: var(--tk-outline); }
    .nav-link {
      display: flex; align-items: center; gap: 10px; padding: 7px 11px; border-radius: 9px;
      font-size: 13px; font-weight: 500; color: var(--tk-muted); margin-bottom: 2px;
    }
    .nav-link:hover { background: #e2e8ff; color: var(--tk-ink); }
    .nav-link.active { background: var(--tk-indigo); color: #fff; font-weight: 600; }
    .main-wrap { padding: 82px 24px 36px 276px; max-width: 1700px; margin: 0 auto; }
    .user-chip { display: inline-flex; align-items: center; gap: 8px; padding: 4px 10px; border-radius: 999px; background: #fff; border: 1px solid var(--tk-border); }
    @media (max-width: 960px) {
      .sidebar { transform: translateX(-100%); transition: transform 180ms ease; }
      .sidebar.open { transform: translateX(0); }
      .main-wrap { padding: 80px 16px 28px; }
    }
  `],
  template: `
    <header class="topbar">
      <div style="display:flex;align-items:center;gap:12px">
        <button class="tk-btn tk-btn-sm" type="button" (click)="menuOpen.set(!menuOpen())" aria-label="Toggle Menu"><i class="ri-menu-line"></i></button>
        <a class="brand" routerLink="/dashboard"><img src="images/logo/logo.png" alt="Teckausigy" /><span class="tk-badge tk-badge-indigo">17 Modules</span></a>
        <div class="pill tk-mono" *ngIf="health()"><span class="dot"></span><span>{{ latencyMs() }}ms</span></div>
      </div>

      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <a class="tk-btn tk-btn-sm" href="/portal" target="_self"><i class="ri-command-line"></i>Portal</a>
        <a class="tk-btn tk-btn-sm" href="/app/dashboard" target="_self"><i class="ri-apps-2-line"></i>Full /app</a>

        <select *ngIf="auth.currentUser()?.AccessibleCampuses?.length" class="tk-select" style="width:auto;padding:5px 9px;font-size:12px"
                [value]="auth.currentUser()?.CampusId" (change)="onSwitchCampus($event)">
          @for (c of auth.currentUser()?.AccessibleCampuses || []; track c.CampusId) { <option [value]="c.CampusId">{{ c.CampusName }}</option> }
        </select>

        <div class="user-chip" *ngIf="auth.currentUser() as u">
          <i class="ri-shield-user-line" style="color:var(--tk-indigo)"></i>
          <div style="line-height:1.15">
            <div style="font-size:12px;font-weight:700">{{ u.Name }}</div>
            <div style="font-size:10.5px;color:var(--tk-muted)">{{ u.UserType }}{{ u.IsSuperAdmin ? ' • SuperAdmin' : '' }}</div>
          </div>
          <button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="auth.logout()" title="Logout"><i class="ri-logout-box-r-line"></i></button>
        </div>
      </div>
    </header>

    <aside class="sidebar" [class.open]="menuOpen()">
      <div>
        <div style="padding:0 4px 12px">
          <input class="tk-input" style="padding:7px 10px;font-size:12px" [(ngModel)]="navFilter" placeholder="Filter modules..." />
        </div>

        @for (grp of filteredGroups(); track grp.label) {
          <div class="nav-grp">
            <div class="nav-lbl">{{ grp.label }}</div>
            @for (item of grp.items; track item.path) {
              <a class="nav-link" [routerLink]="item.path" routerLinkActive="active" (click)="closeMobile()">
                <i [class]="item.icon"></i>{{ item.title }}
              </a>
            }
          </div>
        }
      </div>

      <div style="border-top:1px solid var(--tk-border);padding-top:10px;font-size:11px;color:var(--tk-muted)">
        <div><strong>Teckausigy Angular 19</strong></div>
        <div class="tk-mono">Clean Uncompiled Source</div>
      </div>
    </aside>

    <main class="main-wrap"><router-outlet /></main>
  `
})
export class ShellComponent implements OnInit {
  readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);

  readonly menuOpen = signal(false);
  readonly health = signal<any>(null);
  readonly latencyMs = signal(0);
  navFilter = '';

  readonly navGroups = [
    {
      label: 'Executive & Admissions',
      items: [
        { path: '/dashboard', title: 'Dashboard', icon: 'ri-dashboard-3-line' },
        { path: '/crm', title: 'Admissions CRM', icon: 'ri-user-add-line' },
        { path: '/front-office', title: 'Visitors & Gate Pass', icon: 'ri-shield-check-line' }
      ]
    },
    {
      label: 'Students & Academics',
      items: [
        { path: '/students', title: 'Students, Att & Houses', icon: 'ri-group-line' },
        { path: '/academics', title: 'Courses, Timetable & LMS', icon: 'ri-book-open-line' },
        { path: '/exams', title: 'Exams, Q-Bank & Marks', icon: 'ri-award-line' },
        { path: '/doc-hub', title: 'Certificates & ID Cards', icon: 'ri-pass-valid-line' }
      ]
    },
    {
      label: 'Finance & Facilities',
      items: [
        { path: '/finance', title: 'Finance, Razorpay & Vouchers', icon: 'ri-wallet-3-line' },
        { path: '/library', title: 'Library Catalog', icon: 'ri-book-2-line' },
        { path: '/hostel', title: 'Hostel & Rooms', icon: 'ri-building-2-line' },
        { path: '/inventory', title: 'Inventory & Vendors', icon: 'ri-archive-line' },
        { path: '/transport', title: 'Fleet GPS Telemetry', icon: 'ri-bus-line' }
      ]
    },
    {
      label: 'HR, Comms, CMS & AI',
      items: [
        { path: '/hr', title: 'HRMS, Leaves & Shifts', icon: 'ri-team-line' },
        { path: '/comms', title: 'Chategy, WA & Mail', icon: 'ri-chat-3-line' },
        { path: '/cms', title: 'CMS, Events & Tasks', icon: 'ri-calendar-event-line' },
        { path: '/ai', title: 'AI Copilot & SQL', icon: 'ri-sparkling-2-line' },
        { path: '/admin', title: 'Audit Logs, Roles & Config', icon: 'ri-settings-3-line' }
      ]
    }
  ];

  filteredGroups() {
    const q = this.navFilter.trim().toLowerCase();
    if (!q) return this.navGroups;
    return this.navGroups
      .map(g => ({ ...g, items: g.items.filter(i => i.title.toLowerCase().includes(q)) }))
      .filter(g => g.items.length > 0);
  }

  ngOnInit(): void {
    this.auth.ensureUserLoaded().subscribe();
    const t0 = performance.now();
    this.api.getHealth().subscribe({ next: h => { this.health.set(h); this.latencyMs.set(Math.round(performance.now() - t0)); } });
  }

  closeMobile(): void { if (window.innerWidth <= 960) this.menuOpen.set(false); }

  onSwitchCampus(ev: Event): void {
    const id = (ev.target as HTMLSelectElement).value;
    if (!id) return;
    this.auth.switchCampus(id).subscribe(() => {
      const url = this.router.url;
      this.router.navigateByUrl('/dashboard', { skipLocationChange: true }).then(() => this.router.navigateByUrl(url));
    });
  }
}
