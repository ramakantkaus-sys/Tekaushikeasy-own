import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../core/services/auth.service';
import { ApiService } from '../core/services/api.service';

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [CommonModule, RouterOutlet, RouterLink, RouterLinkActive],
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
      position: fixed; top: 62px; left: 0; bottom: 0; width: 244px; z-index: 40;
      background: #f8faff; border-right: 1px solid var(--tk-border);
      padding: 14px 10px; overflow-y: auto; display: flex; flex-direction: column; justify-content: space-between;
    }
    .nav-grp { margin-bottom: 16px; }
    .nav-lbl { padding: 0 10px 6px; font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; color: var(--tk-outline); }
    .nav-link {
      display: flex; align-items: center; gap: 10px; padding: 8px 11px; border-radius: 9px;
      font-size: 13px; font-weight: 500; color: var(--tk-muted); margin-bottom: 2px;
    }
    .nav-link:hover { background: #e2e8ff; color: var(--tk-ink); }
    .nav-link.active { background: var(--tk-indigo); color: #fff; font-weight: 600; }
    .main-wrap { padding: 82px 24px 36px 268px; max-width: 1700px; margin: 0 auto; }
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
        <button class="tk-btn tk-btn-sm" type="button" (click)="menuOpen.set(!menuOpen())" aria-label="Toggle Menu">
          <i class="ri-menu-line"></i>
        </button>
        <a class="brand" routerLink="/dashboard">
          <img src="images/logo/logo.png" alt="Teckausigy" />
          <span class="tk-badge tk-badge-indigo">Source Build</span>
        </a>
        <div class="pill tk-mono" *ngIf="health()">
          <span class="dot"></span>
          <span>{{ health().database }} • {{ latencyMs() }}ms</span>
        </div>
      </div>

      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <a class="tk-btn tk-btn-sm" href="/portal" target="_self"><i class="ri-command-line"></i>Command Center</a>
        <a class="tk-btn tk-btn-sm" href="/app/dashboard" target="_self"><i class="ri-apps-2-line"></i>Legacy /app</a>

        <select *ngIf="auth.currentUser()?.AccessibleCampuses?.length"
                class="tk-select" style="width:auto;padding:5px 9px;font-size:12px"
                [value]="auth.currentUser()?.CampusId"
                (change)="onSwitchCampus($event)">
          @for (c of auth.currentUser()?.AccessibleCampuses || []; track c.CampusId) {
            <option [value]="c.CampusId">{{ c.CampusName }}</option>
          }
        </select>

        <div class="user-chip" *ngIf="auth.currentUser() as u">
          <i class="ri-shield-user-line" style="color:var(--tk-indigo)"></i>
          <div style="line-height:1.15">
            <div style="font-size:12px;font-weight:700">{{ u.Name }}</div>
            <div style="font-size:10.5px;color:var(--tk-muted)">{{ u.UserType }}{{ u.IsSuperAdmin ? ' • SuperAdmin' : '' }}</div>
          </div>
          <button class="tk-btn tk-btn-sm tk-btn-danger" type="button" (click)="auth.logout()" title="Logout">
            <i class="ri-logout-box-r-line"></i>
          </button>
        </div>
      </div>
    </header>

    <aside class="sidebar" [class.open]="menuOpen()">
      <div>
        <div class="nav-grp">
          <div class="nav-lbl">Executive ERP</div>
          <a class="nav-link" routerLink="/dashboard" routerLinkActive="active" (click)="closeMobile()"><i class="ri-dashboard-3-line"></i>Dashboard</a>
          <a class="nav-link" routerLink="/crm" routerLinkActive="active" (click)="closeMobile()"><i class="ri-user-add-line"></i>Admissions CRM</a>
          <a class="nav-link" routerLink="/students" routerLinkActive="active" (click)="closeMobile()"><i class="ri-group-line"></i>Students &amp; Attendance</a>
          <a class="nav-link" routerLink="/finance" routerLinkActive="active" (click)="closeMobile()"><i class="ri-wallet-3-line"></i>Finance &amp; Razorpay</a>
        </div>

        <div class="nav-grp">
          <div class="nav-lbl">Academics &amp; People</div>
          <a class="nav-link" routerLink="/academics" routerLinkActive="active" (click)="closeMobile()"><i class="ri-book-open-line"></i>Courses, LMS &amp; Exams</a>
          <a class="nav-link" routerLink="/hr" routerLinkActive="active" (click)="closeMobile()"><i class="ri-team-line"></i>Faculty &amp; HRMS</a>
        </div>

        <div class="nav-grp">
          <div class="nav-lbl">Comms, Fleet &amp; AI</div>
          <a class="nav-link" routerLink="/comms" routerLinkActive="active" (click)="closeMobile()"><i class="ri-chat-3-line"></i>Chategy, WA &amp; Mail</a>
          <a class="nav-link" routerLink="/transport" routerLinkActive="active" (click)="closeMobile()"><i class="ri-bus-line"></i>Fleet GPS Telemetry</a>
          <a class="nav-link" routerLink="/ai" routerLinkActive="active" (click)="closeMobile()"><i class="ri-sparkling-2-line"></i>AI Copilot &amp; SQL</a>
          <a class="nav-link" routerLink="/admin" routerLinkActive="active" (click)="closeMobile()"><i class="ri-settings-3-line"></i>Audit Logs &amp; Settings</a>
        </div>
      </div>

      <div style="border-top:1px solid var(--tk-border);padding-top:10px;font-size:11px;color:var(--tk-muted)">
        <div><strong>Teckausigy Angular 19</strong></div>
        <div class="tk-mono">Clean Uncompiled Source</div>
      </div>
    </aside>

    <main class="main-wrap">
      <router-outlet />
    </main>
  `
})
export class ShellComponent implements OnInit {
  readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);

  readonly menuOpen = signal(false);
  readonly health = signal<any>(null);
  readonly latencyMs = signal(0);

  ngOnInit(): void {
    this.auth.ensureUserLoaded().subscribe();
    const t0 = performance.now();
    this.api.getHealth().subscribe({
      next: h => {
        this.health.set(h);
        this.latencyMs.set(Math.round(performance.now() - t0));
      }
    });
  }

  closeMobile(): void {
    if (window.innerWidth <= 960) this.menuOpen.set(false);
  }

  onSwitchCampus(ev: Event): void {
    const id = (ev.target as HTMLSelectElement).value;
    if (!id) return;
    this.auth.switchCampus(id).subscribe(() => {
      const url = this.router.url;
      this.router.navigateByUrl('/dashboard', { skipLocationChange: true }).then(() => this.router.navigateByUrl(url));
    });
  }
}
